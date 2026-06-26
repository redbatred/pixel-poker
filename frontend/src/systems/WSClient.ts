import { ServerMessage, ClientMessage } from '../types';

type Handler = (msg: ServerMessage) => void;

export class WSClient {
  private ws: WebSocket | null = null;
  private handlers: Handler[] = [];
  private url: string;
  private reconnectDelay = 1000;
  private shouldReconnect = true;

  constructor(url: string) {
    this.url = url;
  }

  public connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url);
      } catch (e) {
        reject(e);
        return;
      }
      this.ws.onopen = () => {
        console.log('WebSocket connected');
        this.reconnectDelay = 1000;
        resolve();
      };
      this.ws.onmessage = (ev) => this.onMessage(ev);
      this.ws.onclose = () => {
        console.log('WebSocket closed');
        if (this.shouldReconnect) {
          setTimeout(() => this.connect().catch(() => {}), this.reconnectDelay);
          this.reconnectDelay = Math.min(5000, this.reconnectDelay * 2);
        }
      };
      this.ws.onerror = (err) => {
        console.error('WebSocket error', err);
        reject(err);
      };
    });
  }

  private onMessage(ev: MessageEvent): void {
    try {
      const msg: ServerMessage = JSON.parse(ev.data);
      for (const h of this.handlers) {
        h(msg);
      }
    } catch (e) {
      console.error('Failed to parse message', e);
    }
  }

  public onMessage_(handler: Handler): void {
    this.handlers.push(handler);
  }

  public send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    this.ws?.close();
  }
}