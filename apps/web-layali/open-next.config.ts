import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// Every page is rendered per request (it reads the API address at runtime), so no cache store is needed.
export default defineCloudflareConfig();
