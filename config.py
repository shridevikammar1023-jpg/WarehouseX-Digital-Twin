"""
WarehouseX configuration.

All settings come from environment variables so the same code runs
locally and on a hosting platform. Locally, put them in a `.env` file
(see `.env.example`).

Both naming styles are accepted:
  MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DB
  MYSQLHOST  / MYSQLPORT  / MYSQLUSER  / MYSQLPASSWORD  / MYSQLDATABASE
(the second set is what Railway's MySQL service provides automatically).
"""

import os

try:
    from dotenv import load_dotenv
    # Always load the .env that sits next to this file, whatever
    # folder the app is started from.
    load_dotenv(
        os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"),
        override=True,
    )
except ImportError:
    print("[config] python-dotenv is not installed; .env was not loaded. "
          "Run: pip install python-dotenv")


def _env(*names, default=None):
    for name in names:
        value = os.environ.get(name)
        if value not in (None, ""):
            return value
    return default


class Config:
    SECRET_KEY = _env("SECRET_KEY", default="change-me")

    MYSQL_HOST = _env("MYSQL_HOST", "MYSQLHOST", default="127.0.0.1")
    MYSQL_PORT = int(_env("MYSQL_PORT", "MYSQLPORT", default="3306"))
    MYSQL_USER = _env("MYSQL_USER", "MYSQLUSER", default="root")
    MYSQL_PASSWORD = _env("MYSQL_PASSWORD", "MYSQLPASSWORD", default="")
    MYSQL_DB = _env("MYSQL_DB", "MYSQLDATABASE", default="warehousex")
    MYSQL_CURSORCLASS = "DictCursor"

    DEBUG = _env("FLASK_DEBUG", default="0") == "1"
