import { Injectable } from "@nestjs/common";
import { AsyncLocalStorage } from "async_hooks";

@Injectable()
export class RequestContextService {
  private storage = new AsyncLocalStorage<any>();

  run(callback: () => void) {
    this.storage.run({}, callback);
  }

  set(key: string, value: any) {
    const store = this.storage.getStore();
    if (store) store[key] = value;
  }

  get(key: string) {
    const store = this.storage.getStore();
    return store ? store[key] : null;
  }
}