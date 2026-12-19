/* SPDX-License-Identifier: 0BSD */
/* Single-call xz decoder for the gomoku engine worker (xz-embedded).
 * Returns the number of bytes written, or a negative error code. */
#include <stdint.h>
#include "xz.h"

int unpack(const uint8_t *input, unsigned input_size, uint8_t *output, unsigned output_capacity)
{
    struct xz_buf buf = {input, 0, input_size, output, 0, output_capacity};
    xz_crc32_init();
    xz_crc64_init();
    struct xz_dec *decoder = xz_dec_init(XZ_SINGLE, 0);
    if (!decoder)
        return -1;
    enum xz_ret ret = xz_dec_run(decoder, &buf);
    xz_dec_end(decoder);
    if (ret != XZ_STREAM_END || buf.in_pos != input_size)
        return -2 - (int)ret;
    return (int)buf.out_pos;
}
