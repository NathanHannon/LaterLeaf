import PostalMime from 'postal-mime';

export interface Env {
  LATERLEAF_API_URL: string;
  NEWSLETTER_WEBHOOK_SECRET: string;
}

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    try {
      const rawEmail = await new Response(message.raw).arrayBuffer();
      const parsed = await new PostalMime().parse(rawEmail);

      const apiBase = env.LATERLEAF_API_URL.replace(/\/+$/, '');
      const endpoint = `${apiBase}/api/v1/webhooks/newsletter/inbound`;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Newsletter-Secret': env.NEWSLETTER_WEBHOOK_SECRET,
        },
        body: JSON.stringify({
          to: message.to,
          from: message.from,
          subject: parsed.subject || message.headers.get('subject') || 'Newsletter',
          html: parsed.html || '',
          text: parsed.text || '',
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error(
          JSON.stringify({
            event: 'newsletter_forward_failed',
            status: response.status,
            to: message.to,
            error: errText.slice(0, 300),
          }),
        );
        if (response.status === 403) {
          message.setReject('Weekly LaterLeaf free newsletter limit reached.');
        }
        return;
      }

      console.log(
        JSON.stringify({
          event: 'newsletter_forwarded',
          to: message.to,
          from: message.from,
        }),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'newsletter_worker_error',
          to: message.to,
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  },
};
