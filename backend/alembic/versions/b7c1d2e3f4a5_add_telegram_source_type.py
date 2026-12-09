"""add telegram to source type enum

Revision ID: b7c1d2e3f4a5
Revises: 743da9a85c6a
Create Date: 2026-12-09 18:40:00.000000
"""
from typing import Sequence, Union

from alembic import op


revision: str = "b7c1d2e3f4a5"
down_revision: Union[str, None] = "743da9a85c6a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        # ALTER TYPE ADD VALUE cannot run inside a transaction on some Postgres setups.
        with op.get_context().autocommit_block():
            op.execute("ALTER TYPE sourcetype ADD VALUE IF NOT EXISTS 'telegram'")


def downgrade() -> None:
    # Removing a value from a Postgres enum is not supported safely.
    pass
