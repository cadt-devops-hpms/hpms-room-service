// Loads .env (if present) before anything reads process.env. Real env vars win.
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on the environment.
}
