"""Password derivation shared by participant and administrator credentials."""
import hashlib

MIN_PASSWORD_LENGTH = 8


def password_hash(password, salt):
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**15, r=8, p=3,
                          maxmem=64 * 1024 * 1024, dklen=32)
