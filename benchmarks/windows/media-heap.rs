// SPDX-License-Identifier: Apache-2.0
// Added to private Windows benchmark copies only. All queries refer to this process.
use std::ffi::c_void;
type Handle = *mut c_void;

#[repr(C)]
#[derive(Default)]
struct HeapSummaryData {
    cb: u32,
    allocated: usize,
    committed: usize,
    reserved: usize,
    max_reserved: usize,
}

#[repr(C)]
#[derive(Default)]
struct MemoryData {
    cb: u32,
    faults: u32,
    peak: usize,
    working: usize,
    peak_paged: usize,
    paged: usize,
    peak_nonpaged: usize,
    nonpaged: usize,
    pagefile: usize,
    peak_pagefile: usize,
    committed: usize,
    private_working: usize,
    shared_commit: usize,
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetProcessHeap() -> Handle;
    fn HeapSummary(heap: Handle, flags: u32, data: *mut HeapSummaryData) -> i32;
    fn GetCurrentProcess() -> Handle;
    fn K32GetProcessMemoryInfo(process: Handle, data: *mut MemoryData, size: u32) -> i32;
}

#[link(name = "pdh")]
unsafe extern "system" {
    fn PdhOpenQueryW(source: *const u16, user: usize, output: *mut Handle) -> u32;
    fn PdhAddEnglishCounterW(
        query: Handle,
        path: *const u16,
        user: usize,
        output: *mut Handle,
    ) -> u32;
    fn PdhCollectQueryData(query: Handle) -> u32;
    fn PdhGetFormattedCounterArrayW(
        counter: Handle,
        format: u32,
        size: *mut u32,
        count: *mut u32,
        items: *mut c_void,
    ) -> u32;
    fn PdhCloseQuery(query: Handle) -> u32;
}

#[repr(C)]
struct Counter {
    name: *const u16,
    status: u32,
    value: i64,
}

struct Query(Handle);
impl Drop for Query {
    fn drop(&mut self) {
        // SAFETY: this object owns one successful query and closes it once.
        unsafe {
            PdhCloseQuery(self.0);
        }
    }
}

fn gpu() -> Option<(usize, usize)> {
    let prefix: Vec<_> = format!("pid_{}_", std::process::id())
        .encode_utf16()
        .collect();
    let mut query = std::ptr::null_mut();
    // SAFETY: each buffer is owned for the full call; PDH writes signed 64-bit
    // counts into aligned memory. Only entries with this exact PID are summed.
    unsafe {
        if PdhOpenQueryW(std::ptr::null(), 0, &mut query) != 0 {
            return None;
        }
        let query = Query(query);
        let mut handles = [std::ptr::null_mut(); 2];
        for (i, kind) in ["Dedicated", "Shared"].iter().enumerate() {
            let path: Vec<_> = format!(r"\GPU Process Memory(*)\{kind} Usage")
                .encode_utf16()
                .chain([0])
                .collect();
            if PdhAddEnglishCounterW(query.0, path.as_ptr(), 0, &mut handles[i]) != 0 {
                return None;
            }
        }
        if PdhCollectQueryData(query.0) != 0 {
            return None;
        }
        let mut sums = [0usize; 2];
        for (slot, handle) in handles.into_iter().enumerate() {
            let (mut bytes, mut count) = (0u32, 0u32);
            const LARGE: u32 = 0x400;
            if PdhGetFormattedCounterArrayW(
                handle,
                LARGE,
                &mut bytes,
                &mut count,
                std::ptr::null_mut(),
            ) != 0x800007d2
            {
                return None;
            }
            let mut buffer = vec![0u64; (bytes as usize).div_ceil(8) + 512];
            bytes = (buffer.len() * 8) as u32;
            if PdhGetFormattedCounterArrayW(
                handle,
                LARGE,
                &mut bytes,
                &mut count,
                buffer.as_mut_ptr().cast(),
            ) != 0
            {
                return None;
            }
            let mut matched = false;
            for i in 0..count as usize {
                let item = &*buffer.as_ptr().cast::<Counter>().add(i);
                if item.status <= 1
                    && !item.name.is_null()
                    && prefix
                        .iter()
                        .enumerate()
                        .all(|(j, ch)| *item.name.add(j) == *ch)
                {
                    sums[slot] += item.value.max(0) as usize;
                    matched = true;
                }
            }
            if !matched {
                return None;
            }
        }
        Some((sums[0], sums[1]))
    }
}

fn encoded() -> (usize, usize) {
    let root =
        std::path::PathBuf::from(std::env::var_os("PHOENIX_MEDIA_ROOT").expect("test media"));
    let mut count = 0;
    let mut size = 0;
    for dir in ["avatars", "emoji", "media"] {
        for file in std::fs::read_dir(root.join(dir)).unwrap().flatten() {
            let url = format!(
                "file:///{}",
                file.path().to_string_lossy().replace('\\', "/")
            );
            if let Some(key) = loader::resolve(&url, None)
                && let Some(data) = loader::loader().encoded(&key.key())
            {
                count += 1;
                size += data.len();
            }
        }
    }
    (count, size)
}

#[derive(Debug, Clone, Default, JsObject)]
pub struct PrivateStats {
    pub heap_allocated: usize,
    pub heap_committed: usize,
    pub heap_reserved: usize,
    pub private_bytes: usize,
    pub private_working: usize,
    pub gpu_valid: bool,
    pub gpu_dedicated: usize,
    pub gpu_shared: usize,
    pub encoded_count: usize,
    pub encoded_bytes: usize,
}

/// Process-local measurements in the standalone Windows diagnostic host.
#[module]
pub struct MemoryProbe;

#[module]
impl MemoryProbe {
    /// Read the counters without returning any image names or content.
    pub fn sample() -> PrivateStats {
        let mut heap = HeapSummaryData {
            cb: size_of::<HeapSummaryData>() as u32,
            ..Default::default()
        };
        let mut mem = MemoryData {
            cb: size_of::<MemoryData>() as u32,
            ..Default::default()
        };
        // SAFETY: handles are for our own process. Both structures have the
        // documented Windows x64 layout and are initialized to the right size.
        unsafe {
            assert_ne!(HeapSummary(GetProcessHeap(), 0, &mut heap), 0);
            assert_ne!(
                K32GetProcessMemoryInfo(GetCurrentProcess(), &mut mem, mem.cb),
                0
            );
        }
        let (encoded_count, encoded_bytes) = encoded();
        let measured = gpu();
        let (gpu_dedicated, gpu_shared) = measured.unwrap_or_default();
        PrivateStats {
            heap_allocated: heap.allocated,
            heap_committed: heap.committed,
            heap_reserved: heap.reserved,
            private_bytes: mem.committed,
            private_working: mem.private_working,
            gpu_valid: measured.is_some(),
            gpu_dedicated,
            gpu_shared,
            encoded_count,
            encoded_bytes,
        }
    }

    /// Release the encoded cache while keeping decoded images.
    pub fn drop_encoded() {
        loader::loader().clear();
    }
    /// Release decoded images that have no active leases.
    pub fn drop_decoded() {
        budget().clear();
    }
}
