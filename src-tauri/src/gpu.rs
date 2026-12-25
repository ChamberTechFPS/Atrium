//! System-wide utilization of the busiest individual GPU engine across adapters.
use std::{collections::HashMap, ptr, sync::Mutex, time::Instant};

#[repr(C)]
struct Item {
    name: *const u16,
    status: u32,
    // PDH_FMT_COUNTERVALUE contains an 8-byte union. We request PDH_FMT_DOUBLE.
    value: f64,
}

#[link(name = "pdh")]
extern "system" {
    fn PdhOpenQueryW(source: *const u16, user: usize, query: *mut isize) -> u32;
    fn PdhAddEnglishCounterW(
        query: isize,
        path: *const u16,
        user: usize,
        counter: *mut isize,
    ) -> u32;
    fn PdhCollectQueryData(query: isize) -> u32;
    fn PdhGetFormattedCounterArrayW(
        counter: isize,
        format: u32,
        bytes: *mut u32,
        count: *mut u32,
        items: *mut Item,
    ) -> u32;
    fn PdhCloseQuery(query: isize) -> u32;
}

struct Query {
    handle: isize,
    counter: isize,
    last: Option<Instant>,
    cached: Option<f64>,
}
impl Drop for Query {
    fn drop(&mut self) {
        unsafe {
            PdhCloseQuery(self.handle);
        }
    }
}
impl Query {
    fn open() -> Option<Self> {
        let mut handle = 0;
        if unsafe { PdhOpenQueryW(ptr::null(), 0, &mut handle) } != 0 {
            return None;
        }
        let mut q = Query {
            handle,
            counter: 0,
            last: None,
            cached: None,
        };
        let path: Vec<u16> = r"\GPU Engine(*)\Utilization Percentage"
            .encode_utf16()
            .chain([0])
            .collect();
        if unsafe { PdhAddEnglishCounterW(handle, path.as_ptr(), 0, &mut q.counter) } != 0 {
            return None;
        }
        Some(q)
    }

    fn read(&self) -> Option<f64> {
        const MORE_DATA: u32 = 0x800007d2;
        const DOUBLE: u32 = 0x200;
        let (mut bytes, mut count) = (0u32, 0u32);
        // One aligned allocation holds both PDH's items and the UTF-16 names.
        unsafe {
            if PdhGetFormattedCounterArrayW(
                self.counter,
                DOUBLE,
                &mut bytes,
                &mut count,
                ptr::null_mut(),
            ) != MORE_DATA
                || !(1..=16_777_216).contains(&bytes)
            {
                return None;
            }
            let mut buf = vec![0u64; (bytes as usize).div_ceil(8)];
            let items = buf.as_mut_ptr().cast::<Item>();
            if PdhGetFormattedCounterArrayW(self.counter, DOUBLE, &mut bytes, &mut count, items)
                != 0
                || count as usize > buf.len() * 8 / std::mem::size_of::<Item>()
            {
                return None;
            }
            let mut totals = HashMap::new();
            let names = std::slice::from_raw_parts(buf.as_ptr().cast::<u16>(), buf.len() * 4);
            for item in std::slice::from_raw_parts(items, count as usize) {
                if item.status > 1 || item.name.is_null() {
                    continue;
                }
                let Some(offset) = (item.name as usize).checked_sub(names.as_ptr() as usize) else {
                    continue;
                };
                let Some(tail) = names.get(offset / 2..) else {
                    continue;
                };
                let Some(end) = tail.iter().take(512).position(|&c| c == 0) else {
                    continue;
                };
                add(
                    &mut totals,
                    &String::from_utf16_lossy(&tail[..end]),
                    item.value,
                );
            }
            totals.into_values().reduce(f64::max).map(|v| v.min(100.0))
        }
    }
}

// Sum process shares of the same adapter, physical GPU and engine index.
fn add(totals: &mut HashMap<String, f64>, name: &str, value: f64) {
    if !value.is_finite() || value < 0.0 {
        return;
    }
    let Some((_, id)) = name.split_once("_luid_") else {
        return;
    };
    let Some((engine, _)) = id.split_once("_engtype_") else {
        return;
    };
    if engine.contains("_phys_") && engine.contains("_eng_") {
        *totals.entry(engine.to_string()).or_default() += value;
    }
}

/// The first poll primes the rate counter. Unsupported drivers return None.
pub fn sample() -> Option<f64> {
    static QUERY: Mutex<Option<Query>> = Mutex::new(None);
    let mut state = QUERY.lock().ok()?;
    if state.is_none() {
        *state = Query::open()
    }
    let q = state.as_mut()?;
    if q.last.is_some_and(|t| t.elapsed().as_millis() < 500) {
        return q.cached;
    }
    if unsafe { PdhCollectQueryData(q.handle) } != 0 {
        *state = None;
        return None;
    }
    let previous = q.last.replace(Instant::now());
    q.cached = previous
        .filter(|t| t.elapsed().as_secs() < 30)
        .and_then(|_| q.read());
    q.cached
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn separates_adapters_and_engine_indices() {
        let mut totals = HashMap::new();
        for (id, adapter, engine, value) in [
            (1, 0, 0, 20.),
            (2, 0, 0, 35.),
            (1, 1, 0, 45.),
            (2, 0, 1, 30.),
            (3, 0, 0, f64::NAN),
        ] {
            add(
                &mut totals,
                &format!("pid_{id}_luid_0x0_0x{adapter}_phys_0_eng_{engine}_engtype_3D"),
                value,
            )
        }
        assert_eq!(totals.len(), 3);
        assert_eq!(totals.into_values().reduce(f64::max), Some(55.0));
    }
    #[test]
    #[ignore = "Windows hardware probe"]
    fn probe() {
        sample();
        std::thread::sleep(std::time::Duration::from_secs(1));
        let value = sample();
        println!("Busiest GPU engine: {value:?}");
        assert!(value.is_none_or(|v| (0.0..=100.0).contains(&v)));
    }
}
