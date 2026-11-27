export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-client-request-id',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
};

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

export const handleOptions = (req: Request) => req.method === 'OPTIONS'
  ? new Response('ok', { headers: corsHeaders })
  : null;
