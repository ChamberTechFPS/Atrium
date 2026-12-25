//! Reads scheduled tasks inside this process, the way schtasks.exe does. It only reads: changes
//! still go through schtasks.exe.
use std::{
    ffi::c_void,
    mem::zeroed,
    ptr::{null, null_mut},
    slice,
};
use windows_sys::{
    core::{GUID, HRESULT},
    Win32::{
        Foundation::{SysAllocString, SysFreeString, SysStringLen, E_POINTER, RPC_E_CHANGED_MODE},
        System::{Com::*, Variant::VARIANT},
    },
};

const TASK_SCHEDULER: GUID = GUID::from_u128(0x0f87369f_a4e5_4cfc_bd3e_73e6154572dd);
const ITASK_SERVICE: GUID = GUID::from_u128(0x2faba4c7_4da9_4013_9697_20cc3fd40f85);

// Positions in the COM method tables, from taskschd.h.
const RELEASE: usize = 2;
const SERVICE_GET_FOLDER: usize = 7;
const SERVICE_CONNECT: usize = 10;
const FOLDER_GET_TASK: usize = 13;
const TASK_GET_XML: usize = 20;

type Release = unsafe extern "system" fn(*mut c_void) -> u32;
type Connect =
    unsafe extern "system" fn(*mut c_void, VARIANT, VARIANT, VARIANT, VARIANT) -> HRESULT;
/// GetFolder and GetTask: a path in, an object out.
type Open = unsafe extern "system" fn(*mut c_void, *const u16, *mut *mut c_void) -> HRESULT;
type GetText = unsafe extern "system" fn(*mut c_void, *mut *const u16) -> HRESULT;

/// The definition of one task. None when Windows doesn't show it to this user, an error when the
/// Task Scheduler library itself can't be used.
pub(super) fn xml(path: &str) -> Result<Option<String>, HRESULT> {
    // Declared first, so COM ends after every object is released.
    let _com = Com::start()?;
    let root = root()?;
    Ok(read(&root, path).ok())
}

/// COM on this thread, for as long as this lives.
pub(super) struct Com {
    ours: bool,
}
impl Com {
    pub(super) fn start() -> Result<Self, HRESULT> {
        // SAFETY: the reserved pointer is null. Drop balances every successful call.
        match unsafe { CoInitializeEx(null(), COINIT_MULTITHREADED as u32) } {
            // The thread already uses the other threading model, which works here too.
            RPC_E_CHANGED_MODE => Ok(Self { ours: false }),
            code => check(code).map(|()| Self { ours: true }),
        }
    }
}
impl Drop for Com {
    fn drop(&mut self) {
        if self.ours {
            // SAFETY: this ends the successful CoInitializeEx in `start`, on the same thread.
            unsafe { CoUninitialize() }
        }
    }
}

/// One owned reference to a COM object. Never null.
struct Object(*mut c_void);
impl Object {
    fn new(code: HRESULT, raw: *mut c_void) -> Result<Self, HRESULT> {
        check(code)?;
        if raw.is_null() {
            return Err(E_POINTER);
        }
        Ok(Self(raw))
    }
    /// SAFETY: `slot` must be a method of this object's interface and `F` its exact signature.
    unsafe fn method<F: Copy>(&self, slot: usize) -> F {
        *(*self.0.cast::<*const F>()).add(slot)
    }
    /// SAFETY: `slot` must be a method of this object's interface that matches `Open`.
    unsafe fn open(&self, slot: usize, path: &str) -> Result<Self, HRESULT> {
        let path = Text::new(path);
        let mut found = null_mut();
        let code = self.method::<Open>(slot)(self.0, path.0, &mut found);
        Self::new(code, found)
    }
}
impl Drop for Object {
    fn drop(&mut self) {
        // SAFETY: every COM object has Release, and this gives back the only reference held here.
        unsafe {
            self.method::<Release>(RELEASE)(self.0);
        }
    }
}

/// A string COM allocated. Null means empty.
struct Text(*const u16);
impl Text {
    fn new(s: &str) -> Self {
        let wide: Vec<u16> = s.encode_utf16().chain([0]).collect();
        // SAFETY: `wide` ends in NUL and outlives the call, which copies it.
        Self(unsafe { SysAllocString(wide.as_ptr()) })
    }
    fn read(&self) -> String {
        if self.0.is_null() {
            return String::new();
        }
        // SAFETY: a BSTR holds SysStringLen units and stays alive as long as `self`.
        String::from_utf16_lossy(unsafe {
            slice::from_raw_parts(self.0, SysStringLen(self.0) as usize)
        })
    }
}
impl Drop for Text {
    fn drop(&mut self) {
        // SAFETY: this owns the string, and null is allowed.
        unsafe { SysFreeString(self.0) }
    }
}

fn check(code: HRESULT) -> Result<(), HRESULT> {
    if code < 0 {
        Err(code)
    } else {
        Ok(())
    }
}

/// The top folder of this PC's tasks, as the current user sees it.
fn root() -> Result<Object, HRESULT> {
    let mut raw = null_mut();
    // SAFETY: the slots and signatures are those of ITaskService, the interface asked for. Four
    // zeroed (empty) VARIANTs mean this PC and the current user.
    unsafe {
        let code = CoCreateInstance(
            &TASK_SCHEDULER,
            null_mut(),
            CLSCTX_INPROC_SERVER,
            &ITASK_SERVICE,
            &mut raw,
        );
        let service = Object::new(code, raw)?;
        let connect: Connect = service.method(SERVICE_CONNECT);
        check(connect(service.0, zeroed(), zeroed(), zeroed(), zeroed()))?;
        service.open(SERVICE_GET_FOLDER, "\\")
    }
}

fn read(root: &Object, path: &str) -> Result<String, HRESULT> {
    let mut raw = null();
    // SAFETY: `root` is an ITaskFolder and its GetTask gives an IRegisteredTask. `raw` is null or
    // a string that now belongs to `Text`.
    unsafe {
        let task = root.open(FOLDER_GET_TASK, path)?;
        let code = task.method::<GetText>(TASK_GET_XML)(task.0, &mut raw);
        let text = Text(raw);
        check(code).map(|()| text.read())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Reads a task that doesn't exist, on a new thread that already uses `model`, if any. Then
    /// says what starting COM with `next` returns.
    fn leaves(model: Option<COINIT>, next: COINIT) -> HRESULT {
        std::thread::spawn(move || unsafe {
            if let Some(model) = model {
                assert_eq!(CoInitializeEx(null(), model as u32), 0);
            }
            for _ in 0..3 {
                assert_eq!(xml(r"\Atrium\No such task"), Ok(None));
            }
            let code = CoInitializeEx(null(), next as u32);
            for balance in [code >= 0, model.is_some()] {
                if balance {
                    CoUninitialize();
                }
            }
            code
        })
        .join()
        .unwrap()
    }

    #[test]
    fn reading_leaves_com_as_it_was() {
        const FRESH: HRESULT = 0;
        const ALREADY: HRESULT = 1;
        let (many, one) = (COINIT_MULTITHREADED, COINIT_APARTMENTTHREADED);
        assert_eq!(leaves(None, one), FRESH);
        assert_eq!(leaves(Some(one), one), ALREADY);
        assert_eq!(leaves(Some(many), many), ALREADY);
    }
}
