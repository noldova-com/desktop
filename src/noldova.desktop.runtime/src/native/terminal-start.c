/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

#include <stdint.h>
#include <stdlib.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

int main(int argc, char **argv) {
  if (argc == 1)
    return 73;
  if (argc < 5)
    return 1;
  const pid_t parent = (pid_t)strtol(argv[1], NULL, 10);
  const char *gate = argv[2];
  const uint64_t limit = strtoull(argv[3], NULL, 10) * 1000000ULL;
  const uint64_t started = clock_gettime_nsec_np(CLOCK_MONOTONIC);
  struct stat status;
  while (lstat(gate, &status) == 0) {
    if (getppid() != parent)
      return 1;
    if (clock_gettime_nsec_np(CLOCK_MONOTONIC) - started >= limit) {
      rmdir(gate);
      break;
    }
    usleep(100);
  }
  if (getppid() != parent)
    return 1;
  execvp(argv[4], argv + 4);
  return 1;
}
