import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

@Injectable()
export class RequestContextService {
  private storage = new AsyncLocalStorage<Record<string, unknown>>();

  run(callback: () => void): void {
    this.storage.run({}, callback);
  }

  set(key: string, value: unknown): void {
    const store = this.storage.getStore();
    if (store) store[key] = value;
  }

  get(key: string): unknown {
    const store = this.storage.getStore();
    return store ? store[key] : null;
  }
}
