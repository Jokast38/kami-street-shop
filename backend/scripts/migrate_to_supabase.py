"""Recopie la base MongoDB de Kami Street dans Supabase (schéma `kami`) —
migration du 2026-12-15. Les images y sont déjà (Supabase Storage).

MongoDB reste la base en service tant que Render n'a pas DB_BACKEND=supabase :
ce script ne fait que LIRE MongoDB. Chaque collection devient une table
`kami."<collection>"` (_id, doc jsonb, seq), lue par pgdoc.py.

Le schéma `kami` n'est pas exposé par l'API Supabase et les rôles anon /
authenticated n'y ont aucun droit : seul le backend y accède.

Adresse Postgres : KAMI_PG_URL si défini, sinon SUPABASE_DATABASE_URL du .env.
Depuis un poste sans IPv6, utiliser l'adresse du pooler Supabase.

Usage (depuis backend/) :
    python scripts/migrate_to_supabase.py              # copie complète (ÉCRASE kami.* dans Supabase)
    python scripts/migrate_to_supabase.py --status     # compare les nombres de documents
    python scripts/migrate_to_supabase.py --rattrapage # après la bascule : ajoute dans Supabase
                                                       # les documents de MongoDB qui n'y sont pas
    python scripts/migrate_to_supabase.py --retour     # retour arrière : ajoute dans MongoDB
                                                       # les documents de Supabase qui n'y sont pas

ATTENTION : la copie complète écrase Supabase. Ne plus la lancer une fois Render
passé sur Supabase (on perdrait ce qui a été écrit depuis) : utiliser --rattrapage.
--rattrapage et --retour n'écrasent jamais un document existant. Un document
modifié des deux côtés est signalé, pas fusionné.
"""
import asyncio
import json
import os
import sys
from collections import Counter

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

import asyncpg  # noqa: E402
from bson import Decimal128, ObjectId  # noqa: E402
from dotenv import dotenv_values  # noqa: E402
from motor.motor_asyncio import AsyncIOMotorClient  # noqa: E402

from pgdoc import decode, encode  # noqa: E402

ENV = dotenv_values(os.path.join(BACKEND, ".env"))
SCHEMA = os.getenv("SUPABASE_DB_SCHEMA", "kami")

# Toujours MongoDB : c'est la source de la copie.
mongo = AsyncIOMotorClient(os.getenv("MONGO_URL") or ENV["MONGO_URL"])[os.getenv("DB_NAME") or ENV["DB_NAME"]]

# Fichiers GridFS (images.files / images.chunks) : vides, les images sont dans Supabase Storage.
IGNORER = {"images.files", "images.chunks"}


def _ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _table(name: str) -> str:
    return f"{SCHEMA}.{_ident(name)}"


def to_json(value, types: Counter):
    if isinstance(value, Decimal128):
        types["decimal"] += 1
        return float(str(value))
    if isinstance(value, dict):
        return {str(k): to_json(v, types) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_json(v, types) for v in value]
    return encode(value)


async def _pg():
    url = os.getenv("KAMI_PG_URL") or ENV.get("SUPABASE_DATABASE_URL")
    if not url:
        sys.exit("SUPABASE_DATABASE_URL manquant dans .env")
    from urllib.parse import urlparse
    try:
        u = urlparse(url)
        cible = f"{u.username}@{u.hostname}:{u.port}"
    except ValueError:
        cible = "adresse illisible"
    source = "KAMI_PG_URL" if os.getenv("KAMI_PG_URL") else "SUPABASE_DATABASE_URL du .env"
    print(f"Supabase : {cible} (depuis {source})", flush=True)
    try:
        con = await asyncpg.connect(url, statement_cache_size=0, timeout=30)
    except OSError as e:
        sys.exit(
            f"\nConnexion impossible ({e}).\n"
            "- L'hôte doit être aws-0-eu-west-1.pooler.supabase.com et l'utilisateur postgres.<ref> "
            "(Supabase -> Connect -> Session pooler) ; l'adresse directe db.<ref>.supabase.co ne passe pas sans IPv6.\n"
            "- Si l'hôte affiché est bizarre : encoder le mot de passe (@ -> %40, # -> %23, / -> %2F, : -> %3A, % -> %25)."
        )
    await con.set_type_codec("jsonb", encoder=lambda v: json.dumps(v, ensure_ascii=False),
                             decoder=json.loads, schema="pg_catalog")
    return con


async def prepare_schema(con) -> None:
    await con.execute(f"create schema if not exists {SCHEMA}")
    await con.execute(f"revoke all on schema {SCHEMA} from anon, authenticated, public")
    await con.execute(f"alter default privileges in schema {SCHEMA} revoke all on tables from anon, authenticated, public")


async def prepare_table(con, name: str) -> None:
    t, short = _table(name), name[:40]
    await con.execute(f"create table if not exists {t} (_id text primary key, doc jsonb not null, seq bigserial)")
    await con.execute(f"create index if not exists {_ident(short + '_seq_idx')} on {t} (seq)")
    await con.execute(f"alter table {t} enable row level security")
    await con.execute(f"revoke all on {t} from anon, authenticated, public")
    await con.execute(f"create index if not exists {_ident(short + '_doc_gin')} on {t} using gin (doc jsonb_path_ops)")
    await con.execute(f"create index if not exists {_ident(short + '_id_idx')} on {t} ((doc->>'id'))")


async def _names() -> list:
    return sorted(n for n in await mongo.list_collection_names() if not n.startswith("system.") and n not in IGNORER)


async def copy_all() -> None:
    con = await _pg()
    await prepare_schema(con)
    total = 0
    for name in await _names():
        types = Counter()
        rows = []
        async for d in mongo[name].find({}):
            _id = d.pop("_id")
            rows.append((str(_id), to_json(d, types)))
        async with con.transaction():
            await prepare_table(con, name)
            await con.execute(f"truncate {_table(name)} restart identity")
            if rows:
                await con.executemany(f"insert into {_table(name)} (_id, doc) values ($1, $2)", rows)
        total += len(rows)
        extra = f"  (types convertis : {dict(types)})" if types else ""
        print(f"{name}: {len(rows)}{extra}", flush=True)
    await con.close()
    print(f"\n{len(await _names())} collections, {total} documents dans {SCHEMA}.*")


async def _pg_docs(con, name: str) -> dict:
    if await con.fetchval("select to_regclass($1)", _table(name)) is None:
        return {}
    return {r["_id"]: r["doc"] for r in await con.fetch(f"select _id, doc from {_table(name)}")}


async def status() -> None:
    con = await _pg()
    ecarts = 0
    for name in await _names():
        n_mongo = await mongo[name].count_documents({})
        if await con.fetchval("select to_regclass($1)", _table(name)) is None:
            n_pg = "absente"
        else:
            n_pg = await con.fetchval(f"select count(*) from {_table(name)}")
        ecarts += n_pg != n_mongo
        print(f"{'OK ' if n_pg == n_mongo else '≠  '} {name}: MongoDB {n_mongo} / Supabase {n_pg}")
    await con.close()
    print(f"\n{ecarts} collection(s) différente(s)")


async def rattrapage() -> None:
    """MongoDB -> Supabase, documents manquants seulement."""
    con = await _pg()
    await prepare_schema(con)
    ajoutes, modifies = 0, []
    for name in await _names():
        await prepare_table(con, name)
        pg_docs = await _pg_docs(con, name)
        rows = []
        async for d in mongo[name].find({}):
            _id = str(d.pop("_id"))
            body = to_json(d, Counter())
            if _id not in pg_docs:
                rows.append((_id, body))
            elif pg_docs[_id] != body:
                modifies.append(f"{name}/{_id}")
        if rows:
            await con.executemany(f"insert into {_table(name)} (_id, doc) values ($1, $2) on conflict (_id) do nothing", rows)
            print(f"{name}: {len(rows)} document(s) ajouté(s)", flush=True)
            ajoutes += len(rows)
    await con.close()
    print(f"\n{ajoutes} document(s) ajouté(s) dans Supabase.")
    if modifies:
        print(f"{len(modifies)} document(s) différent(s) entre les deux bases (non fusionnés) : {modifies[:30]}")


async def retour() -> None:
    """Supabase -> MongoDB, documents manquants seulement (retour arrière)."""
    con = await _pg()
    ajoutes = 0
    tables = sorted(r["table_name"] for r in await con.fetch("select table_name from information_schema.tables where table_schema = $1", SCHEMA))
    for name in tables:
        existants = {str(d["_id"]) async for d in mongo[name].find({}, {"_id": 1})}
        manquants = []
        for _id, doc in (await _pg_docs(con, name)).items():
            if _id in existants:
                continue
            d = decode(doc)
            d["_id"] = ObjectId(_id) if ObjectId.is_valid(_id) else _id
            manquants.append(d)
        if manquants:
            await mongo[name].insert_many(manquants)
            print(f"{name}: {len(manquants)} document(s) ajouté(s) dans MongoDB", flush=True)
            ajoutes += len(manquants)
    await con.close()
    print(f"\n{ajoutes} document(s) ajouté(s) dans MongoDB.")


if __name__ == "__main__":
    if "--status" in sys.argv:
        asyncio.run(status())
    elif "--rattrapage" in sys.argv:
        asyncio.run(rattrapage())
    elif "--retour" in sys.argv:
        asyncio.run(retour())
    else:
        asyncio.run(copy_all())
