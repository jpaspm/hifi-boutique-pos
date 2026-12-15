// Server-Sent Events: pushes live stock changes to every open POS / inventory screen.
const clients = new Set();

export function sseHandler(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
}

/** changes: [{ variantId, stock }] */
export function broadcastStock(changes) {
  if (!changes?.length) return;
  const msg = `event: stock\ndata: ${JSON.stringify(changes)}\n\n`;
  for (const c of clients) c.write(msg);
}
