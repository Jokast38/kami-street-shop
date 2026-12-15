"""Corrige les liens vers l'ancien WordPress dans les articles déjà en base.

Usage (depuis backend/) : python scripts/corriger_liens_blog.py [--appliquer]
Sans --appliquer : affiche seulement ce qui changerait. Relançable sans risque.
"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from dotenv import load_dotenv  # noqa: E402
from motor.motor_asyncio import AsyncIOMotorClient  # noqa: E402
from blog_links import corriger_liens  # noqa: E402

load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"))


async def main(appliquer: bool):
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    modifies = 0
    async for art in db.blog.find({"content": {"$regex": "lime-aardvark-343643"}}, {"_id": 0, "id": 1, "slug": 1, "content": 1}):
        nouveau = corriger_liens(art["content"])
        if nouveau != art["content"]:
            modifies += 1
            if appliquer:
                await db.blog.update_one({"id": art["id"]}, {"$set": {"content": nouveau}})
    reste = await db.blog.count_documents({"content": {"$regex": "lime-aardvark-343643"}})
    print(f"{modifies} articles {'corrigés' if appliquer else 'à corriger'} ; restant avec l'ancien domaine : {reste}")


if __name__ == "__main__":
    asyncio.run(main("--appliquer" in sys.argv))
