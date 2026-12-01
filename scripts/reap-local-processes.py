"""Run a foreground command under a child subreaper in a Linux container."""

import ctypes
import os
import signal
import sys


def main(command):
    if sys.platform != "linux" or not command:
        sys.exit("Usage on Linux: python3 scripts/reap-local-processes.py COMMAND [ARG ...]")

    pr_set_child_subreaper = 36
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(pr_set_child_subreaper, 1, 0, 0, 0) != 0:
        raise OSError(ctypes.get_errno(), "Could not enable Linux child subreaping")

    child = os.fork()
    if child == 0:
        os.execvp(command[0], command)

    def forward(signum, _frame):
        try:
            os.kill(child, signum)
        except ProcessLookupError:
            pass

    for signum in (signal.SIGINT, signal.SIGTERM):
        signal.signal(signum, forward)
    while True:
        pid, status = os.waitpid(-1, 0)
        if pid == child:
            code = os.waitstatus_to_exitcode(status)
            return code if code >= 0 else 128 - code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
