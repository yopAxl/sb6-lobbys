import { Redis } from '@upstash/redis';

export interface KV {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, exSeconds?: number): Promise<void>;
  /** SET NX EX: true si este llamador obtuvo el candado. */
  setNx(key: string, exSeconds: number): Promise<boolean>;
  /** Contador con ventana fija: devuelve el valor tras incrementar. */
  incrWindow(key: string, windowSeconds: number): Promise<number>;
}

function upstashFromEnv(): KV | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const redis = new Redis({ url, token });
  return {
    async get<T>(key: string): Promise<T | null> {
      return (await redis.get<T>(key)) ?? null;
    },
    async set(key, value, exSeconds) {
      if (exSeconds) await redis.set(key, value, { ex: exSeconds });
      else await redis.set(key, value);
    },
    async setNx(key, exSeconds) {
      const res = await redis.set(key, '1', { nx: true, ex: exSeconds });
      return res === 'OK';
    },
    async incrWindow(key, windowSeconds) {
      const n = await redis.eval<number[], number>(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        [key],
        [windowSeconds]
      );
      return Number(n);
    },
  };
}

function memoryKV(): KV {
  const store = new Map<string, { json: string; exp: number }>();
  const alive = (key: string) => {
    const e = store.get(key);
    if (!e) return undefined;
    if (e.exp && e.exp < Date.now()) {
      store.delete(key);
      return undefined;
    }
    return e;
  };
  return {
    async get<T>(key: string): Promise<T | null> {
      const e = alive(key);
      return e ? (JSON.parse(e.json) as T) : null;
    },
    async set(key, value, exSeconds) {
      store.set(key, {
        json: JSON.stringify(value),
        exp: exSeconds ? Date.now() + exSeconds * 1000 : 0,
      });
    },
    async setNx(key, exSeconds) {
      if (alive(key)) return false;
      store.set(key, { json: '"1"', exp: Date.now() + exSeconds * 1000 });
      return true;
    },
    async incrWindow(key, windowSeconds) {
      const e = alive(key);
      const n = (e ? (JSON.parse(e.json) as number) : 0) + 1;
      store.set(key, { json: String(n), exp: e?.exp || Date.now() + windowSeconds * 1000 });
      return n;
    },
  };
}

let instance: KV | null = null;
let warned = false;

export function getKV(): KV {
  if (instance) return instance;
  const real = upstashFromEnv();
  if (!real && process.env.NODE_ENV === 'production' && !warned) {
    warned = true;
    console.warn('[kv] Sin credenciales de Redis: usando memoria por instancia (degradado).');
  }
  instance = real ?? memoryKV();
  return instance;
}
