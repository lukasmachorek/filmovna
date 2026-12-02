"""Atomic no-replace rename for Linux filesystems without hardlinks (e.g. exFAT)."""
import ctypes
import errno
import json
import os
import sys

libc = ctypes.CDLL(None, use_errno=True)
try:
    rename = libc.renameat2
except AttributeError:
    print(json.dumps({"code": "ENOSYS"}))
    sys.exit(1)
rename.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
rename.restype = ctypes.c_int
if rename(-100, os.fsencode(sys.argv[1]), -100, os.fsencode(sys.argv[2]), 1) != 0:
    print(json.dumps({"code": errno.errorcode.get(ctypes.get_errno(), "EIO")}))
    sys.exit(1)
