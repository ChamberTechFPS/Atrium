// @ts-check

/** Bytes in the same binary gigabytes Windows shows. @param {number} bytes */
export const formatBytes = (bytes) => (bytes / 1024 ** 3).toFixed(1) + " GB";
