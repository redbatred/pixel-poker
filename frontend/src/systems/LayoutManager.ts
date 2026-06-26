import { Application, Container } from 'pixi.js';

export interface SeatLayout {
  x: number;
  y: number;
  cardX: number;
  cardY: number;
  chipX: number;
  chipY: number;
  scale: number;
}

export interface Layout {
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  isMobile: boolean;
  scale: number;
  cardScale: number;
  seats: SeatLayout[];
  communityCardY: number;
  potY: number;
  messageY: number;
  buttonBarY: number;
  tableRadiusX: number;
  tableRadiusY: number;
}

const MAX_SEATS = 9;

export class LayoutManager {
  private app: Application;

  constructor(app: Application) {
    this.app = app;
  }

  public compute(): Layout {
    const width = this.app.screen.width;
    const height = this.app.screen.height;
    const isMobile = width < 768 || height < 560;
    const centerX = width / 2;
    const centerY = height * (isMobile ? 0.43 : 0.46);

    const marginX = isMobile ? 60 : 96;
    const marginTop = isMobile ? 66 : 92;
    const marginBottom = isMobile ? 140 : 168; // room for buttons + human's cards

    const ringX = isMobile ? 30 : 56;
    const ringY = isMobile ? 26 : 46;

    const availW = width - marginX * 2;
    const availH = (height - marginBottom) - marginTop;

    let tableRadiusX = Math.min(availW / 2 - ringX - (isMobile ? 26 : 36), isMobile ? 190 : 440);
    let tableRadiusY = Math.min(availH / 2 - ringY - (isMobile ? 18 : 28), isMobile ? 150 : 270);
    tableRadiusX = Math.max(tableRadiusX, 110);
    tableRadiusY = Math.max(tableRadiusY, 84);

    const scale = isMobile
      ? Math.min(width / 400, height / 700)
      : Math.min(width / 1280, height / 720);

    // Playing cards grow on bigger screens.
    const cardScale = isMobile
      ? Math.max(0.55, Math.min(0.9, Math.min(width, height) / 640))
      : Math.max(1.0, Math.min(1.75, Math.min(width, height) / 600));

    const seats: SeatLayout[] = [];
    for (let i = 0; i < MAX_SEATS; i++) {
      const angle = this.seatAngle(i, MAX_SEATS);
      let seatX = centerX + Math.cos(angle) * (tableRadiusX + ringX);
      let seatY = centerY + Math.sin(angle) * (tableRadiusY + ringY);
      // Keep seats fully on-screen.
      seatX = Math.max(marginX, Math.min(width - marginX, seatX));
      seatY = Math.max(marginTop, Math.min(height - marginBottom, seatY));

      const cardX = seatX - Math.cos(angle) * (isMobile ? 35 : 50);
      const cardY = seatY - Math.sin(angle) * (isMobile ? 25 : 40);
      const chipX = seatX - Math.cos(angle) * (isMobile ? 25 : 38);
      const chipY = seatY - Math.sin(angle) * (isMobile ? 20 : 30);

      seats.push({ x: seatX, y: seatY, cardX, cardY, chipX, chipY, scale: isMobile ? 0.66 : 1.0 });
    }

    return {
      width,
      height,
      centerX,
      centerY,
      isMobile,
      scale,
      cardScale,
      seats,
      communityCardY: centerY + tableRadiusY * 0.16,
      potY: centerY - (isMobile ? 64 : 92),
      messageY: centerY + (isMobile ? 58 : 84),
      buttonBarY: height - (isMobile ? 54 : 64),
      tableRadiusX,
      tableRadiusY,
    };
  }

  // Seat 0 at bottom-center (the human). Others distributed clockwise around the oval.
  private seatAngle(seatIndex: number, total: number): number {
    const baseAngle = Math.PI / 2;
    const step = (Math.PI * 2) / total;
    return baseAngle + seatIndex * step;
  }

  public applyScale(container: Container, layout: Layout): void {
    void layout;
    void container;
  }
}
