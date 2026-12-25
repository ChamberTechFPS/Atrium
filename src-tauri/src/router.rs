//! Finds this PC's router and times a few pings to it. No other address is ever contacted.
use crate::R;
use serde_json::{json, Value};
use std::{net::Ipv4Addr, thread::sleep, time::Duration};
use windows_sys::Win32::{
    Foundation::{HANDLE, INVALID_HANDLE_VALUE},
    NetworkManagement::IpHelper::*,
    Networking::WinSock::{AF_INET, SOCKADDR_INET},
};

/// Without `confirm` nothing is sent. With it, the router is looked up again first and only
/// pinged while it still has that address.
pub fn check(confirm: Option<&str>) -> R<Value> {
    answer(next_hop(&routes(), interface_metric), confirm, ping_times)
}

fn answer(
    hop: Option<Ipv4Addr>,
    confirm: Option<&str>,
    ping: impl FnOnce(Ipv4Addr) -> Vec<u32>,
) -> R<Value> {
    // Only the route Windows prefers counts. A public one, such as a VPN's, must not fall
    // through to the next private router.
    let hop = hop
        .filter(Ipv4Addr::is_private)
        .ok_or("Could not identify an active private IPv4 gateway.")?;
    let address = hop.to_string();
    let times = match confirm {
        Some(confirmed) if confirmed != address => {
            return Err("The gateway changed. Check the address again.".into())
        }
        Some(_) => ping(hop),
        None => vec![],
    };
    Ok(json!({ "address": address, "times": times }))
}

fn ipv4(address: &SOCKADDR_INET) -> Ipv4Addr {
    // SAFETY: every bit pattern is a valid address, and the table only holds IPv4 rows.
    Ipv4Addr::from(unsafe { address.Ipv4.sin_addr.S_un.S_addr }.to_ne_bytes())
}

/// The next hop of the default route with the lowest route plus interface metric.
/// When several are equal, the first one Windows lists wins.
fn next_hop(
    routes: &[MIB_IPFORWARD_ROW2],
    interface_metric: impl Fn(&MIB_IPFORWARD_ROW2) -> Option<u32>,
) -> Option<Ipv4Addr> {
    routes
        .iter()
        .filter(|route| {
            route.DestinationPrefix.PrefixLength == 0
                && ipv4(&route.DestinationPrefix.Prefix).is_unspecified()
                && !ipv4(&route.NextHop).is_unspecified()
        })
        // An interface that has just disappeared adds nothing.
        .min_by_key(|route| {
            u64::from(route.Metric) + u64::from(interface_metric(route).unwrap_or(0))
        })
        .map(|route| ipv4(&route.NextHop))
}

/// Every IPv4 route. Without any, Windows reports an error, which means no router as well.
fn routes() -> Vec<MIB_IPFORWARD_ROW2> {
    let mut table = std::ptr::null_mut();
    // SAFETY: on success Windows returns a table with NumEntries rows, copied before it is freed.
    unsafe {
        if GetIpForwardTable2(AF_INET, &mut table) != 0 {
            return vec![];
        }
        let first = (&raw const (*table).Table).cast();
        let routes = std::slice::from_raw_parts(first, (*table).NumEntries as usize).to_vec();
        FreeMibTable(table.cast());
        routes
    }
}

fn interface_metric(route: &MIB_IPFORWARD_ROW2) -> Option<u32> {
    // SAFETY: the row is a plain structure that Windows initializes, then fills in.
    unsafe {
        let mut row: MIB_IPINTERFACE_ROW = std::mem::zeroed();
        InitializeIpInterfaceEntry(&mut row);
        row.Family = AF_INET;
        row.InterfaceLuid = route.InterfaceLuid;
        (GetIpInterfaceEntry(&mut row) == 0).then_some(row.Metric)
    }
}

/// Round trips in milliseconds of the pings that were answered, out of ten.
fn ping_times(router: Ipv4Addr) -> Vec<u32> {
    // SAFETY: the handle is only used here and closed below.
    let handle = unsafe { IcmpCreateFile() };
    if handle == INVALID_HANDLE_VALUE {
        return vec![];
    }
    let mut times = vec![];
    for _ in 0..10 {
        times.extend(ping(handle, router));
        sleep(Duration::from_millis(180));
    }
    unsafe { IcmpCloseHandle(handle) };
    times
}

fn ping(handle: HANDLE, to: Ipv4Addr) -> Option<u32> {
    let data = [b'a'; 32];
    let options = IP_OPTION_INFORMATION {
        Ttl: 128,
        Tos: 0,
        Flags: 0,
        OptionsSize: 0,
        OptionsData: std::ptr::null_mut(),
    };
    // Room for one reply, the data it echoes and an ICMP error, aligned for the reply.
    let mut buffer = [0u64; 16];
    const { assert!(16 * 8 >= size_of::<ICMP_ECHO_REPLY>() + 32 + 8) };
    // SAFETY: every pointer is valid for the size passed with it. The call waits for the reply
    // or the timeout, so nothing writes to the buffer afterwards.
    unsafe {
        let replies = IcmpSendEcho(
            handle,
            u32::from_ne_bytes(to.octets()),
            data.as_ptr().cast(),
            data.len() as u16,
            &options,
            buffer.as_mut_ptr().cast(),
            size_of_val(&buffer) as u32,
            600,
        );
        let reply = &*buffer.as_ptr().cast::<ICMP_ECHO_REPLY>();
        (replies > 0 && reply.Status == IP_SUCCESS).then_some(reply.RoundTripTime)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const LAN: [u8; 4] = [192, 168, 1, 1];
    const VPN: [u8; 4] = [203, 0, 113, 1];

    fn address(of: [u8; 4]) -> SOCKADDR_INET {
        let mut address: SOCKADDR_INET = unsafe { std::mem::zeroed() };
        address.Ipv4.sin_family = AF_INET;
        address.Ipv4.sin_addr.S_un.S_addr = u32::from_ne_bytes(of);
        address
    }
    /// A route to `to`/`length` through `hop`. The interface index doubles as its metric.
    fn route(
        to: [u8; 4],
        length: u8,
        hop: [u8; 4],
        metric: u32,
        interface: u32,
    ) -> MIB_IPFORWARD_ROW2 {
        let mut row: MIB_IPFORWARD_ROW2 = unsafe { std::mem::zeroed() };
        row.DestinationPrefix.Prefix = address(to);
        row.DestinationPrefix.PrefixLength = length;
        row.NextHop = address(hop);
        row.Metric = metric;
        row.InterfaceIndex = interface;
        row
    }
    fn default(hop: [u8; 4], metric: u32, interface: u32) -> MIB_IPFORWARD_ROW2 {
        route([0; 4], 0, hop, metric, interface)
    }
    fn chosen(routes: &[MIB_IPFORWARD_ROW2]) -> Option<[u8; 4]> {
        next_hop(routes, |route| Some(route.InterfaceIndex)).map(|hop| hop.octets())
    }
    fn quiet(_: Ipv4Addr) -> Vec<u32> {
        panic!("nothing may be sent")
    }

    #[test]
    fn the_interface_metric_counts() {
        let other = [10, 0, 0, 1];
        assert_eq!(
            chosen(&[default(other, 0, 50), default(LAN, 10, 25)]),
            Some(LAN)
        );
        assert_eq!(
            chosen(&[default(LAN, 10, 25), default(other, 0, 50)]),
            Some(LAN)
        );
        // The sum of the largest metrics does not wrap around to a low one.
        assert_eq!(
            chosen(&[default(other, u32::MAX, 2), default(LAN, 10, 25)]),
            Some(LAN)
        );
    }
    #[test]
    fn equal_routes_keep_the_order_windows_lists() {
        let other = [10, 0, 0, 1];
        assert_eq!(
            chosen(&[default(LAN, 5, 20), default(other, 10, 15)]),
            Some(LAN)
        );
        assert_eq!(
            chosen(&[default(other, 10, 15), default(LAN, 5, 20)]),
            Some(other)
        );
    }
    #[test]
    fn only_default_routes_with_a_next_hop_count() {
        let split = route([0; 4], 1, VPN, 0, 1);
        let subnet = route([192, 168, 1, 0], 24, LAN, 0, 1);
        let on_link = default([0; 4], 0, 1);
        assert_eq!(chosen(&[split, subnet, on_link]), None);
        assert_eq!(
            chosen(&[split, subnet, on_link, default(LAN, 1, 25)]),
            Some(LAN)
        );
    }
    #[test]
    fn an_interface_that_just_went_away_adds_nothing() {
        let routes = [default(LAN, 10, 25), default([10, 0, 0, 1], 20, 7)];
        let metric = |route: &MIB_IPFORWARD_ROW2| (route.InterfaceIndex != 7).then_some(25);
        assert_eq!(next_hop(&routes, metric), Some([10, 0, 0, 1].into()));
        assert_eq!(next_hop(&routes, |_| None), Some(LAN.into()));
    }
    #[test]
    fn a_preferred_public_route_is_not_replaced_by_a_private_one() {
        let hop = next_hop(&[default(LAN, 10, 25), default(VPN, 0, 1)], |_| None);
        assert_eq!(hop, Some(VPN.into()));
        for hop in [
            hop,
            None,
            Some([172, 32, 0, 1].into()),
            Some([100, 64, 0, 1].into()),
        ] {
            for confirm in [None, Some("192.168.1.1"), Some("203.0.113.1")] {
                let error = answer(hop, confirm, quiet).unwrap_err();
                assert_eq!(error, "Could not identify an active private IPv4 gateway.");
            }
        }
    }
    #[test]
    fn only_the_confirmed_router_is_pinged() {
        let router = Some(Ipv4Addr::from(LAN));
        let found = answer(router, None, quiet).unwrap();
        assert_eq!(found, json!({"address": "192.168.1.1", "times": []}));
        for other in [
            "",
            "192.168.1.10",
            "192.168.1.1 ",
            "192.168.001.1",
            "203.0.113.1",
        ] {
            let error = answer(router, Some(other), quiet).unwrap_err();
            assert_eq!(error, "The gateway changed. Check the address again.");
        }
        let ping = |to: Ipv4Addr| {
            assert_eq!(to.octets(), LAN);
            vec![0, 2]
        };
        let tested = answer(router, Some("192.168.1.1"), ping).unwrap();
        assert_eq!(tested, json!({"address": "192.168.1.1", "times": [0, 2]}));
    }
    #[test]
    #[ignore = "reads this PC"]
    fn probe() {
        let start = std::time::Instant::now();
        let found = check(None).is_ok();
        println!("private router: {found}, took {:?}", start.elapsed());
        // This PC always answers itself, so no answer here means the call is wrong.
        let handle = unsafe { IcmpCreateFile() };
        let answered = (0..10).filter_map(|_| ping(handle, Ipv4Addr::LOCALHOST));
        assert_eq!(answered.count(), 10);
        unsafe { IcmpCloseHandle(handle) };
    }
}
