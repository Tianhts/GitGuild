import { build, preview } from 'vite';

export default async function startPreview(config) {
  const { hostname, port } = new URL(config.projects[0].use.baseURL);
  await build();
  const { httpServer } = await preview({
    preview: { host: hostname, port: Number(port), strictPort: true },
  });

  // Keep the server in the runner process so teardown also releases the port on Windows.
  return () => new Promise((resolve, reject) => {
    httpServer.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}
