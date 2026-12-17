"""Participant avatar selection and uploaded image storage."""
from contextlib import closing
from io import BytesIO

from PIL import Image, ImageOps

AVATAR_COUNT = 20
MAX_AVATAR_BYTES = 8 * 1024 * 1024
MAX_AVATAR_PIXELS = 25_000_000
AVATAR_SIZE = (256, 256)


class AvatarImageError(Exception):
    pass


def normalize_avatar_image(raw):
    """Crop a supported raster upload to a square and write fresh WebP pixels."""
    try:
        with Image.open(BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as source:
            if source.width * source.height > MAX_AVATAR_PIXELS:
                raise AvatarImageError("Изображение слишком большое. Максимум 25 мегапикселей.")
            if getattr(source, "is_animated", False):
                raise AvatarImageError("Выбери статичное изображение.")
            ImageOps.exif_transpose(source, in_place=True)
            mode = "RGBA" if source.has_transparency_data else "RGB"
            avatar = ImageOps.fit(source, AVATAR_SIZE, method=Image.Resampling.LANCZOS).convert(mode)
            avatar.info.clear()
            with BytesIO() as output:
                avatar.save(output, format="WEBP", quality=86)
                return output.getvalue()
    except Image.DecompressionBombError:
        raise AvatarImageError("Изображение слишком большое. Максимум 25 мегапикселей.") from None
    except (OSError, ValueError, SyntaxError):
        raise AvatarImageError("Не удалось открыть изображение. Выбери JPG, PNG или WebP.") from None


class ParticipantAvatars:
    def __init__(self, connect):
        self.connect = connect
        with closing(connect()) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS account_avatars (
                    account_id TEXT PRIMARY KEY REFERENCES accounts(id),
                    avatar INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS account_avatar_images (
                    account_id TEXT PRIMARY KEY REFERENCES accounts(id),
                    image BLOB NOT NULL
                );
            """)

    def for_account(self, account_id):
        with closing(self.connect()) as db:
            avatar, uploaded = db.execute("""
                SELECT (SELECT avatar FROM account_avatars WHERE account_id=?),
                    EXISTS(SELECT 1 FROM account_avatar_images WHERE account_id=?)
            """, (account_id, account_id)).fetchone()
        # Account IDs are random UUIDs, so this is a stable random default, including for existing accounts.
        if avatar is None:
            avatar = int(account_id, 16) % AVATAR_COUNT
        return avatar, bool(uploaded)

    def select(self, account_id, avatar):
        with closing(self.connect()) as db, db:
            selected = db.execute("""
                INSERT INTO account_avatars(account_id, avatar)
                SELECT id, ? FROM accounts WHERE id=? AND active=1
                ON CONFLICT(account_id) DO UPDATE SET avatar=excluded.avatar
            """, (avatar, account_id)).rowcount
            if selected:
                db.execute("DELETE FROM account_avatar_images WHERE account_id=?", (account_id,))
            return bool(selected)

    def save_image(self, account_id, image):
        with closing(self.connect()) as db, db:
            return bool(db.execute("""
                INSERT INTO account_avatar_images(account_id, image)
                SELECT id, ? FROM accounts WHERE id=? AND active=1
                ON CONFLICT(account_id) DO UPDATE SET image=excluded.image
            """, (image, account_id)).rowcount)

    def image_for(self, account_id):
        with closing(self.connect()) as db:
            row = db.execute("SELECT image FROM account_avatar_images WHERE account_id=?", (account_id,)).fetchone()
        return row[0] if row else None
