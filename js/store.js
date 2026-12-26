import { isSupabaseConfigured } from './config.js';
import { createDemoStore } from './stores/demo-store.js';
import { createSupabaseStore } from './stores/supabase-store.js';

export function createStore() {
  if (isSupabaseConfigured()) {
    return createSupabaseStore();
  }
  return createDemoStore();
}
