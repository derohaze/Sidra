// SPDX-License-Identifier: AGPL-3.0-or-later

#include "native_shim_internal.h"

#include <libavutil/crc.h>

enum sidra_png_idat_state {
    SIDRA_PNG_BEFORE_IDAT = 0,
    SIDRA_PNG_READING_IDAT = 1,
    SIDRA_PNG_AFTER_IDAT = 2
};

enum sidra_apng_frame_data_kind {
    SIDRA_APNG_NO_FRAME_DATA = 0,
    SIDRA_APNG_IDAT_FRAME_DATA = 1,
    SIDRA_APNG_FDAT_FRAME_DATA = 2
};

struct sidra_apng_chunk {
    uint32_t length;
    const uint8_t *type;
    const uint8_t *payload;
    size_t next_offset;
};

struct sidra_apng_validation {
    const uint8_t *data;
    size_t len;
    size_t offset;
    size_t chunk_count;
    int chunk_index;
    int max_frames;
    size_t max_total_pixels;
    uint32_t width;
    uint32_t height;
    uint32_t declared_frames;
    uint32_t declared_plays;
    uint32_t frame_controls;
    uint32_t next_sequence;
    uint8_t color_type;
    int saw_actl;
    int saw_plte;
    int saw_idat;
    int saw_idat_payload;
    int saw_fdat;
    int saw_iend;
    int active_frame;
    int active_frame_has_data;
    enum sidra_png_idat_state idat_state;
    enum sidra_apng_frame_data_kind active_frame_data;
    const AVCRC *crc_table;
};

static uint32_t sidra_read_be32(const uint8_t *value) {
    assert(value != NULL);
    return ((uint32_t)value[0] << 24) |
           ((uint32_t)value[1] << 16) |
           ((uint32_t)value[2] << 8) |
           (uint32_t)value[3];
}

static int sidra_png_chunk_type_valid(const uint8_t *type) {
    if (type == NULL) return 0;
    for (size_t index = 0; index < 4; index++) {
        uint8_t value = type[index];
        int uppercase = value >= 'A' && value <= 'Z';
        int lowercase = value >= 'a' && value <= 'z';
        if (!uppercase && !lowercase) return 0;
    }
    return (type[2] & 0x20u) == 0;
}

static int sidra_png_chunk_crc_valid(
    const AVCRC *table,
    const struct sidra_apng_chunk *chunk
) {
    assert(table != NULL);
    assert(chunk != NULL);
    uint32_t crc = av_crc(table, UINT32_MAX, chunk->type, 4);
    crc = av_crc(table, crc, chunk->payload, chunk->length) ^ UINT32_MAX;
    uint32_t expected = sidra_read_be32(chunk->payload + chunk->length);
    return crc == expected;
}

static int sidra_png_ihdr_valid(const uint8_t *payload) {
    assert(payload != NULL);
    uint8_t bit_depth = payload[8];
    uint8_t color_type = payload[9];
    int bit_depth_valid = 0;
    switch (color_type) {
        case 0:
            bit_depth_valid = bit_depth == 1 || bit_depth == 2 ||
                              bit_depth == 4 || bit_depth == 8 ||
                              bit_depth == 16;
            break;
        case 2:
        case 4:
        case 6:
            bit_depth_valid = bit_depth == 8 || bit_depth == 16;
            break;
        case 3:
            bit_depth_valid = bit_depth == 1 || bit_depth == 2 ||
                              bit_depth == 4 || bit_depth == 8;
            break;
        default:
            return 0;
    }
    if (!bit_depth_valid) return 0;
    if (payload[10] != 0) return 0;
    if (payload[11] != 0) return 0;
    return payload[12] <= 1;
}

static int sidra_apng_sequence_advance(
    const uint8_t *payload,
    uint32_t *next_sequence
) {
    assert(payload != NULL);
    assert(next_sequence != NULL);
    uint32_t sequence = sidra_read_be32(payload);
    if (sequence > INT_MAX) return -1;
    if (sequence != *next_sequence) return -1;
    if (*next_sequence == UINT32_MAX) return -1;
    *next_sequence += 1;
    return 0;
}

static int sidra_apng_read_chunk(
    struct sidra_apng_validation *validation,
    struct sidra_apng_chunk *chunk
) {
    assert(validation != NULL);
    assert(chunk != NULL);
    if (validation->chunk_count >= SIDRA_MAX_APNG_CHUNKS) {
        return SIDRA_NATIVE_STATUS_WORK_LIMIT_EXCEEDED;
    }
    if (validation->offset > validation->len) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    size_t remaining = validation->len - validation->offset;
    if (remaining < 12) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    uint32_t length = sidra_read_be32(validation->data + validation->offset);
    if ((size_t)length > remaining - 12) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    chunk->length = length;
    chunk->type = validation->data + validation->offset + 4;
    chunk->payload = validation->data + validation->offset + 8;
    chunk->next_offset = validation->offset + 12 + (size_t)length;
    validation->chunk_count++;
    if (!sidra_png_chunk_type_valid(chunk->type)) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (!sidra_png_chunk_crc_valid(validation->crc_table, chunk)) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    return SIDRA_NATIVE_STATUS_OK;
}

static int sidra_apng_accept_ihdr(
    struct sidra_apng_validation *validation,
    const struct sidra_apng_chunk *chunk,
    int is_ihdr
) {
    assert(validation != NULL);
    assert(chunk != NULL);
    if (validation->chunk_index != 0) {
        if (is_ihdr) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
        return SIDRA_NATIVE_STATUS_OK;
    }
    if (!is_ihdr) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (chunk->length != 13) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (!sidra_png_ihdr_valid(chunk->payload)) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    uint32_t width = sidra_read_be32(chunk->payload);
    uint32_t height = sidra_read_be32(chunk->payload + 4);
    if (width == 0 || height == 0) {
        return SIDRA_NATIVE_STATUS_INVALID_DIMENSIONS;
    }
    if (width > SIDRA_MAX_VIDEO_FRAME_DIMENSION) {
        return SIDRA_NATIVE_STATUS_INVALID_DIMENSIONS;
    }
    if (height > SIDRA_MAX_VIDEO_FRAME_DIMENSION) {
        return SIDRA_NATIVE_STATUS_INVALID_DIMENSIONS;
    }
    if ((size_t)width > SIDRA_MAX_VIDEO_PIXELS / (size_t)height) {
        return SIDRA_NATIVE_STATUS_WORK_LIMIT_EXCEEDED;
    }
    validation->width = width;
    validation->height = height;
    validation->color_type = chunk->payload[9];
    return SIDRA_NATIVE_STATUS_OK;
}

static int sidra_apng_accept_actl(
    struct sidra_apng_validation *validation,
    const struct sidra_apng_chunk *chunk
) {
    assert(validation != NULL);
    assert(chunk != NULL);
    if (validation->saw_actl) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->saw_idat) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->frame_controls != 0) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (chunk->length != 8) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    uint32_t declared_frames = sidra_read_be32(chunk->payload);
    uint32_t declared_plays = sidra_read_be32(chunk->payload + 4);
    if (declared_frames == 0) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (declared_frames > INT_MAX) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->max_frames > 0) {
        if (declared_frames > (uint32_t)validation->max_frames) {
            return SIDRA_NATIVE_STATUS_WORK_LIMIT_EXCEEDED;
        }
    }
    validation->declared_frames = declared_frames;
    validation->declared_plays = declared_plays;
    validation->saw_actl = 1;
    return SIDRA_NATIVE_STATUS_OK;
}

static int sidra_apng_frame_geometry_valid(
    const struct sidra_apng_validation *validation,
    const uint8_t *payload
) {
    assert(validation != NULL);
    assert(payload != NULL);
    uint32_t frame_width = sidra_read_be32(payload + 4);
    uint32_t frame_height = sidra_read_be32(payload + 8);
    uint32_t frame_x = sidra_read_be32(payload + 12);
    uint32_t frame_y = sidra_read_be32(payload + 16);
    if (frame_width == 0 || frame_height == 0) return 0;
    if (frame_x > validation->width) return 0;
    if (frame_y > validation->height) return 0;
    if (frame_width > validation->width - frame_x) return 0;
    if (frame_height > validation->height - frame_y) return 0;
    if (validation->frame_controls == 0 && !validation->saw_idat) {
        if (frame_width != validation->width) return 0;
        if (frame_height != validation->height) return 0;
        if (frame_x != 0) return 0;
        if (frame_y != 0) return 0;
    }
    return 1;
}

static int sidra_apng_accept_fctl(
    struct sidra_apng_validation *validation,
    const struct sidra_apng_chunk *chunk
) {
    assert(validation != NULL);
    assert(chunk != NULL);
    if (!validation->saw_actl) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (chunk->length != 26) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->frame_controls >= validation->declared_frames) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (validation->active_frame && !validation->active_frame_has_data) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (sidra_apng_sequence_advance(
            chunk->payload, &validation->next_sequence) != 0) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (!sidra_apng_frame_geometry_valid(validation, chunk->payload)) {
        return SIDRA_NATIVE_STATUS_INVALID_DIMENSIONS;
    }
    if (chunk->payload[24] > 2) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (chunk->payload[25] > 1) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    validation->active_frame = 1;
    validation->active_frame_has_data = 0;
    if (validation->saw_idat) {
        validation->active_frame_data = SIDRA_APNG_FDAT_FRAME_DATA;
    } else {
        validation->active_frame_data = SIDRA_APNG_IDAT_FRAME_DATA;
    }
    validation->frame_controls++;
    return SIDRA_NATIVE_STATUS_OK;
}

static int sidra_apng_accept_plte(
    struct sidra_apng_validation *validation,
    const struct sidra_apng_chunk *chunk
) {
    assert(validation != NULL);
    assert(chunk != NULL);
    if (validation->saw_plte) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->saw_idat) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (chunk->length == 0) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (chunk->length > 768) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (chunk->length % 3 != 0) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->color_type == 0) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->color_type == 4) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    validation->saw_plte = 1;
    return SIDRA_NATIVE_STATUS_OK;
}

static int sidra_apng_accept_idat(
    struct sidra_apng_validation *validation,
    const struct sidra_apng_chunk *chunk
) {
    assert(validation != NULL);
    assert(chunk != NULL);
    if (!validation->saw_actl) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->idat_state == SIDRA_PNG_AFTER_IDAT) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (validation->saw_fdat) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->color_type == 3 && !validation->saw_plte) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (validation->active_frame) {
        if (validation->active_frame_data == SIDRA_APNG_FDAT_FRAME_DATA) {
            return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
        }
    }
    validation->idat_state = SIDRA_PNG_READING_IDAT;
    validation->saw_idat = 1;
    if (chunk->length == 0) return SIDRA_NATIVE_STATUS_OK;
    validation->saw_idat_payload = 1;
    if (validation->active_frame) {
        if (validation->active_frame_data == SIDRA_APNG_IDAT_FRAME_DATA) {
            validation->active_frame_has_data = 1;
        }
    }
    return SIDRA_NATIVE_STATUS_OK;
}

static int sidra_apng_accept_fdat(
    struct sidra_apng_validation *validation,
    const struct sidra_apng_chunk *chunk
) {
    assert(validation != NULL);
    assert(chunk != NULL);
    if (!validation->saw_actl) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (chunk->length <= 4) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (!validation->saw_idat) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->idat_state != SIDRA_PNG_AFTER_IDAT) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (!validation->active_frame) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->active_frame_data != SIDRA_APNG_FDAT_FRAME_DATA) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (sidra_apng_sequence_advance(
            chunk->payload, &validation->next_sequence) != 0) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    validation->active_frame_has_data = 1;
    validation->saw_fdat = 1;
    return SIDRA_NATIVE_STATUS_OK;
}

static int sidra_apng_accept_iend(
    struct sidra_apng_validation *validation,
    const struct sidra_apng_chunk *chunk
) {
    assert(validation != NULL);
    assert(chunk != NULL);
    if (chunk->length != 0) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (chunk->next_offset != validation->len) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (!validation->active_frame) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (!validation->active_frame_has_data) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    validation->saw_iend = 1;
    return SIDRA_NATIVE_STATUS_OK;
}

static int sidra_apng_process_chunk(
    struct sidra_apng_validation *validation,
    const struct sidra_apng_chunk *chunk
) {
    assert(validation != NULL);
    assert(chunk != NULL);
    int is_ihdr = memcmp(chunk->type, "IHDR", 4) == 0;
    int is_plte = memcmp(chunk->type, "PLTE", 4) == 0;
    int is_idat = memcmp(chunk->type, "IDAT", 4) == 0;
    int is_iend = memcmp(chunk->type, "IEND", 4) == 0;
    int known_critical = is_ihdr || is_plte || is_idat || is_iend;
    if ((chunk->type[0] & 0x20u) == 0 && !known_critical) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (validation->idat_state == SIDRA_PNG_READING_IDAT && !is_idat) {
        validation->idat_state = SIDRA_PNG_AFTER_IDAT;
    }
    int status = sidra_apng_accept_ihdr(validation, chunk, is_ihdr);
    if (status != SIDRA_NATIVE_STATUS_OK) return status;
    if (memcmp(chunk->type, "acTL", 4) == 0) {
        return sidra_apng_accept_actl(validation, chunk);
    }
    if (memcmp(chunk->type, "fcTL", 4) == 0) {
        return sidra_apng_accept_fctl(validation, chunk);
    }
    if (is_plte) return sidra_apng_accept_plte(validation, chunk);
    if (is_idat) return sidra_apng_accept_idat(validation, chunk);
    if (memcmp(chunk->type, "fdAT", 4) == 0) {
        return sidra_apng_accept_fdat(validation, chunk);
    }
    if (is_iend) return sidra_apng_accept_iend(validation, chunk);
    return SIDRA_NATIVE_STATUS_OK;
}

static int sidra_apng_finish_validation(
    const struct sidra_apng_validation *validation,
    int *out_width,
    int *out_height,
    int *out_expected_frames,
    uint32_t *out_num_plays
) {
    assert(validation != NULL);
    assert(out_expected_frames != NULL);
    if (!validation->saw_actl) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (!validation->saw_iend) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (!validation->saw_idat) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (!validation->saw_idat_payload) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (validation->offset != validation->len) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (validation->frame_controls != validation->declared_frames) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if (validation->color_type == 3 && !validation->saw_plte) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    if ((size_t)validation->width > SIZE_MAX / (size_t)validation->height) {
        return SIDRA_NATIVE_STATUS_INVALID_DIMENSIONS;
    }
    size_t frame_pixels =
        (size_t)validation->width * (size_t)validation->height;
    if (frame_pixels == 0) return SIDRA_NATIVE_STATUS_INVALID_DIMENSIONS;
    if (frame_pixels > SIZE_MAX / 4u) {
        return SIDRA_NATIVE_STATUS_INVALID_DIMENSIONS;
    }
    if (validation->max_total_pixels > 0) {
        if (frame_pixels > validation->max_total_pixels) {
            return SIDRA_NATIVE_STATUS_WORK_LIMIT_EXCEEDED;
        }
        if ((size_t)validation->declared_frames >
            validation->max_total_pixels / frame_pixels) {
            return SIDRA_NATIVE_STATUS_WORK_LIMIT_EXCEEDED;
        }
    }
    if (out_width != NULL) *out_width = (int)validation->width;
    if (out_height != NULL) *out_height = (int)validation->height;
    *out_expected_frames = (int)validation->declared_frames;
    if (out_num_plays != NULL) *out_num_plays = validation->declared_plays;
    return SIDRA_NATIVE_STATUS_OK;
}

int sidra_validate_complete_apng(
    const uint8_t *data,
    size_t len,
    int max_frames,
    size_t max_total_pixels,
    int *out_width,
    int *out_height,
    int *out_expected_frames,
    uint32_t *out_num_plays
) {
    static const uint8_t signature[8] = {
        0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'
    };
    if (out_width != NULL) *out_width = 0;
    if (out_height != NULL) *out_height = 0;
    if (out_expected_frames == NULL) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    *out_expected_frames = 0;
    if (out_num_plays != NULL) *out_num_plays = 0;
    if (data == NULL) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (len < sizeof(signature)) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (max_frames < 0) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (memcmp(data, signature, sizeof(signature)) != 0) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }

    struct sidra_apng_validation validation = {
        .data = data,
        .len = len,
        .offset = sizeof(signature),
        .max_frames = max_frames,
        .max_total_pixels = max_total_pixels,
        .idat_state = SIDRA_PNG_BEFORE_IDAT,
        .active_frame_data = SIDRA_APNG_NO_FRAME_DATA,
        .crc_table = av_crc_get_table(AV_CRC_32_IEEE_LE),
    };
    if (validation.crc_table == NULL) {
        return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    }
    while (validation.offset < validation.len) {
        struct sidra_apng_chunk chunk;
        int status = sidra_apng_read_chunk(&validation, &chunk);
        if (status != SIDRA_NATIVE_STATUS_OK) return status;
        status = sidra_apng_process_chunk(&validation, &chunk);
        if (status != SIDRA_NATIVE_STATUS_OK) return status;
        validation.offset = chunk.next_offset;
        validation.chunk_index++;
    }
    return sidra_apng_finish_validation(
        &validation, out_width, out_height, out_expected_frames,
        out_num_plays);
}

int sidra_apng_probe(
    const void *buffer,
    size_t len,
    int max_frames,
    size_t max_total_pixels,
    int *width,
    int *height,
    int *frames
) {
    if (width != NULL) *width = 0;
    if (height != NULL) *height = 0;
    if (frames != NULL) *frames = 0;
    if (width == NULL) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (height == NULL) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    if (frames == NULL) return SIDRA_NATIVE_STATUS_CODEC_FAILURE;
    return sidra_validate_complete_apng(
        buffer, len, max_frames, max_total_pixels, width, height, frames,
        NULL);
}
