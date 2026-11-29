import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://htsitrnggexeiglkiyre.supabase.co'
const SUPABASE_ANON_KEY = 'sb_publishable_A2_yUk4COKIBHIdEjGS4Dg_IxXJ43BA'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)