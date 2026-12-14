import { createClient } from '@supabase/supabase-js';
import { readAllPages } from '../../services/pagedQuery';

// Exercise the real Supabase query builder and Content-Range parsing against
// a local in-memory response. No server or configured project is needed.
async function run() {
  const rows = Array.from({ length: 1001 }, (_, id) => ({ id }));
  const offsets: number[] = [];
  const client = createClient('http://localhost:54321', 'local-fixture', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input, init) => {
        const params = new URL(String(input)).searchParams;
        const offset = Number(params.get('offset'));
        const limit = Math.min(Number(params.get('limit')), 300);
        if (params.get('order') !== 'id.asc' || !new Headers(init?.headers).get('prefer')?.includes('count=exact')) {
          throw new Error('The request must include an exact count and stable order');
        }
        if (offsets.length >= 4) throw new Error('Repeated page request');
        offsets.push(offset);
        const page = rows.slice(offset, offset + limit);
        return new Response(JSON.stringify(page), {
          status: 206,
          headers: { 'Content-Range': offset + '-' + (offset + page.length - 1) + '/' + rows.length },
        });
      },
    },
  });
  const result = await readAllPages(client.from('submission_answers')
    .select('id', { count: 'exact' }).order('id'));
  if (result.error) throw result.error;
  if (offsets.join(',') !== '0,300,600,900' || result.count !== rows.length ||
      result.data?.length !== rows.length || result.data.some((row, i) => row.id !== i)) {
    throw new Error('Expected every answer exactly once');
  }
  console.log('Supabase pagination passed with 1,001 answers and a 300-row API cap.');
}
void run();
