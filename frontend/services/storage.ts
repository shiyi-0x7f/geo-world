import { get, set, del } from 'idb-keyval';

// Re-export types from page.tsx (or move them to a shared types file later)
// For now, we redefine a compatible interface or use 'any' for storage, 
// but best practice is shared types. Let's keep it loose for storage service 
// to avoid circular deps if types are in page.tsx.
// Ideally, types should be in `types.ts`.

const STORAGE_KEY = 'geo_world_problems';

export const storage = {
    async getProblems(): Promise<any[]> {
        try {
            const problems = await get(STORAGE_KEY);
            return Array.isArray(problems) ? problems : [];
        } catch (error) {
            console.error('Failed to load problems from IndexedDB:', error);
            return [];
        }
    },

    async saveProblems(problems: any[]): Promise<void> {
        try {
            await set(STORAGE_KEY, problems);
        } catch (error) {
            console.error('Failed to save problems to IndexedDB:', error);
        }
    },

    async clearProblems(): Promise<void> {
        try {
            await del(STORAGE_KEY);
        } catch (error) {
            console.error('Failed to clear problems from IndexedDB:', error);
        }
    },

    // Migration helper
    async migrateFromLocalStorage(): Promise<any[]> {
        if (typeof window === 'undefined') return [];

        // Check if IndexedDB already has data - if so, skip migration
        try {
            const existingData = await get(STORAGE_KEY);
            if (Array.isArray(existingData) && existingData.length > 0) {
                console.log('IndexedDB already has data, skipping migration');
                return existingData;
            }
        } catch (e) {
            console.warn('Could not check existing IndexedDB data:', e);
        }

        const localData = localStorage.getItem(STORAGE_KEY);
        if (localData) {
            try {
                const parsed = JSON.parse(localData);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    console.log('Migrating data from LocalStorage to IndexedDB...');
                    await set(STORAGE_KEY, parsed);
                    // Clear localStorage after successful migration
                    localStorage.removeItem(STORAGE_KEY);
                    console.log('Migration complete, localStorage cleared');
                    return parsed;
                }
            } catch (e) {
                console.error('Migration failed:', e);
            }
        }
        return [];
    }
};
