// Writes replies.json: the interactive page's flash log replies, from the firmware's own log code (lf_ia_trace.c) and
// the simulated flash of its host test. The card and the commands are the host test's made-up ones. Build it against
// the firmware the page flashes, in a checkout of exp/lf-hitag-modes:
//
//   T=<checkout>/firmware/application/src/rfid/nfctag/lf/interactive/tests
//   cc -std=c99 -I$T -I$T/.. -o /tmp/make_replies make_replies.c && /tmp/make_replies v2.3.0-92-g87ae165 > replies.json

#define main host_test_main
#include "test_lf_ia_trace.c"
#undef main

static void put(const char *key, const void *data, size_t n, const char *end) {
    printf(" \"%s\": \"", key);
    for (size_t i = 0; i < n; i++) {
        printf("%02x", ((const uint8_t *)data)[i]);
    }
    printf("\"%s\n", end);
}

int main(int argc, char **argv) {
    fresh(MAX_FLASH);
    for (int i = 0; i < 12; i++) {
        present((uint8_t)(1 + i % 3), i % 3 == 0 ? SUCCESS : i % 3 == 1 ? FAILURE : NONE);
    }
    lf_ia_trace_save_all();
    present(1, SUCCESS);  // stays in RAM, so the stream ends with pending bytes
    lf_ia_trace_info_t info;
    lf_ia_trace_info(&info);
    const uint32_t n = read_all();
    printf("{\n \"firmware\": \"%s\",\n", argc > 1 ? argv[1] : "?");
    put("info", &info, sizeof(info), ",");
    put("stats", lf_ia_trace_stats(), sizeof(lf_ia_stats_t), ",");
    put("stream", g_stream, n, "");
    printf("}\n");
    return 0;
}
