// `at` changes on every successful save, so forms can reset themselves
export type ActionState = { error?: string; ok?: string; at?: number } | undefined;
