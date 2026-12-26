import { isSupabaseConfigured } from './config.js?v=20261226-1';
import { createDemoStore } from './stores/demo-store.js?v=20261226-4';
import { createSupabaseStore } from './stores/supabase-store.js?v=20261226-4';

export function createStore() {
  if (isSupabaseConfigured()) {
    return createSupabaseStore();
  }
  return createDemoStore();
}
