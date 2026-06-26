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
  isPortrait: boolean;
  topBarH: number;
  controlsTop: number; // y where the bottom control deck begins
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
    const isPortrait = height >= width;
    const centerX = width / 2;

    // Top bar (stage/hand info) and the reserved bottom control deck. The table
    // is fitted strictly BETWEEN them so it can never overlap the controls.
    const topBarH = isMobile ? 40 : 54;
    const controlsH = !isMobile ? 168 : isPortrait ? 158 : 120;
    const controlsTop = height - controlsH;

    const marginX = isMobile ? (isPortrait ? 46 : 64) : 96;
    const ringX = isMobile ? 26 : 56;
    const ringY = isMobile ? 22 : 46;

    const playTop = topBarH + (isMobile ? 6 : 10);
    const playBottom = controlsTop - (isMobile ? 6 : 12);
    const centerY = (playTop + playBottom) / 2;
    const playH = playBottom - playTop;
    const playW = width - marginX * 2;

    const padX = isMobile ? 20 : 36;
    const padY = isMobile ? 14 : 28;
    const maxRx = isMobile ? (isPortrait ? 190 : 340) : 440;
    const maxRy = isMobile ? (isPortrait ? 230 : 150) : 270;
    let tableRadiusX = Math.min(playW / 2 - ringX - padX, maxRx);
    let tableRadiusY = Math.min(playH / 2 - ringY - padY, maxRy);
    tableRadiusX = Math.max(tableRadiusX, isMobile ? 92 : 140);
    tableRadiusY = Math.max(tableRadiusY, isMobile ? 66 : 84);
    // Keep a sane oval aspect (never wildly stretched in either direction).
    tableRadiusY = Math.min(tableRadiusY, tableRadiusX * 1.55);
    tableRadiusX = Math.min(tableRadiusX, tableRadiusY * 2.3);

    const scale = isMobile
      ? Math.min(width / 400, height / 700)
      : Math.min(width / 1280, height / 720);

    // Playing cards grow on bigger screens.
    const cardScale = isMobile
      ? Math.max(0.5, Math.min(0.86, Math.min(width, height) / 640))
      : Math.max(1.0, Math.min(1.75, Math.min(width, height) / 600));

    const seatScale = isMobile ? (isPortrait ? 0.62 : 0.58) : 1.0;
    // Leave room below a seat for its name/chip plate so the bottom seat never
    // dips into the control deck (especially tight in landscape).
    const seatClampBottom = controlsTop - (isMobile ? (isPortrait ? 14 : 26) : 12);
    const seats: SeatLayout[] = [];
    for (let i = 0; i < MAX_SEATS; i++) {
      const angle = this.seatAngle(i, MAX_SEATS);
      let seatX = centerX + Math.cos(angle) * (tableRadiusX + ringX);
      let seatY = centerY + Math.sin(angle) * (tableRadiusY + ringY);
      // Keep seats on-screen and clear of the top bar / control deck.
      seatX = Math.max(marginX, Math.min(width - marginX, seatX));
      seatY = Math.max(playTop + 6, Math.min(seatClampBottom, seatY));

      const cardX = seatX - Math.cos(angle) * (isMobile ? 32 : 50);
      const cardY = seatY - Math.sin(angle) * (isMobile ? 22 : 40);
      const chipX = seatX - Math.cos(angle) * (isMobile ? 24 : 38);
      const chipY = seatY - Math.sin(angle) * (isMobile ? 18 : 30);

      seats.push({ x: seatX, y: seatY, cardX, cardY, chipX, chipY, scale: seatScale });
    }

    return {
      width,
      height,
      centerX,
      centerY,
      isMobile,
      isPortrait,
      topBarH,
      controlsTop,
      scale,
      cardScale,
      seats,
      communityCardY: centerY + tableRadiusY * 0.16,
      potY: centerY - tableRadiusY * 0.56,
      messageY: centerY + tableRadiusY * 0.54,
      buttonBarY: height - (isMobile ? 52 : 60),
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
