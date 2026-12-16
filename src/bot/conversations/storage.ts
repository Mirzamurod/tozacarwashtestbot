import { ConversationData, VersionedState, VersionedStateStorage } from '@grammyjs/conversations';
import { Connection } from 'mongoose';

interface StoredConversation {
  _id: string;
  state: string;
  updatedAt: Date;
}

/** 1 kundan beri tegilmagan suhbatlar avtomatik o'chadi */
const TTL_SECONDS = 24 * 60 * 60;

/**
 * Suhbat holatini MongoDB'da saqlaydi — bot qayta ishga tushsa ham
 * yarim qolgan suhbat davom etadi. Holat JSON qatori sifatida saqlanadi.
 */
export function mongoConversationStorage(
  connection: Connection,
): VersionedStateStorage<string, ConversationData> {
  const col = connection.collection<StoredConversation>('bot_conversations');
  void col.createIndex({ updatedAt: 1 }, { expireAfterSeconds: TTL_SECONDS }).catch(() => {});

  return {
    async read(key: string): Promise<VersionedState<ConversationData> | undefined> {
      const doc = await col.findOne({ _id: key });
      return doc ? (JSON.parse(doc.state) as VersionedState<ConversationData>) : undefined;
    },
    async write(key: string, state: VersionedState<ConversationData>): Promise<void> {
      await col.updateOne(
        { _id: key },
        { $set: { state: JSON.stringify(state), updatedAt: new Date() } },
        { upsert: true },
      );
    },
    async delete(key: string): Promise<void> {
      await col.deleteOne({ _id: key });
    },
  };
}
