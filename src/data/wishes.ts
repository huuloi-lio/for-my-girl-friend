export type WishFontStyle = 'serif' | 'sans';

export interface WishItem {
  /** Nội dung lời chúc. Có thể dùng '\n' để chủ động ngắt dòng. */
  text: string;
  /** Thời gian giữ nguyên dòng chữ trên màn hình (milliseconds). */
  holdMs: number;
  /** Kiểu chữ particle: 'serif' (Cormorant Garamond) hoặc 'sans' (Manrope). */
  fontStyle?: WishFontStyle;
  /** Hệ số phóng cỡ chữ nhẹ (mặc định 1). */
  scale?: number;
  /** Độ nghiêng nghệ thuật (chỉ áp dụng khi dùng serif). */
  italic?: boolean;
  /** Cường độ bung hạt khi tan chữ (mặc định 1). */
  dissolveForce?: number;
}

export interface LetterContent {
  eyebrow: string;
  title: string;
  salutation: string;
  paragraphs: string[];
  closing: string;
  signature: string;
  dateLabel: string;
}

export interface FinaleContent {
  headline: string;
  subtitle: string;
  buttonLabel: string;
  replayLabel: string;
}

/**
 * KHU VỰC DỮ LIỆU CHÍNH — DỄ DÀNG CHỈNH SỬA TOÀN BỘ LỜI CHÚC TẠI ĐÂY
 * Chỉ cần sửa nội dung trong mảng WISHES, FINALE và PERSONAL_LETTER.
 */
export const WISHES: WishItem[] = [
  // Mở đầu
  {
    text: 'Hey, cậu...',
    holdMs: 5200,
    fontStyle: 'sans',
    scale: 1.24,
    dissolveForce: 0.9,
  },

  // Thăm hỏi
  {
    text: 'Năm cũ sắp qua rồi,\ndạo này cậu thế nào?',
    holdMs: 6200,
    fontStyle: 'sans',
    scale: 1.06,
    dissolveForce: 1.0,
  },
  {
    text: 'Không biết năm vừa qua đã mang đến\ncho cậu bao nhiêu niềm vui nhỉ?',
    holdMs: 6800,
    fontStyle: 'sans',
    scale: 0.96,
    dissolveForce: 1.02,
  },

  // Lời chúc
  {
    text: 'Chúc cậu một năm mới\nthật nhiều niềm vui.',
    holdMs: 6000,
    fontStyle: 'sans',
    scale: 1.08,
    dissolveForce: 1.0,
  },
  {
    text: 'Mong cậu luôn mạnh khỏe, bình an\nvà gặp thật nhiều điều may mắn.',
    holdMs: 6800,
    fontStyle: 'sans',
    scale: 0.96,
    dissolveForce: 1.05,
  },
  {
    text: 'Mong những dự định của cậu\nđều có thể trở thành hiện thực.',
    holdMs: 6500,
    fontStyle: 'sans',
    scale: 1.0,
    dissolveForce: 1.0,
  },
  {
    text: 'Hy vọng năm nay sẽ dịu dàng\nvới cậu hơn một chút.',
    holdMs: 6400,
    fontStyle: 'sans',
    scale: 1.04,
    dissolveForce: 0.92,
  },

  // Lời nhắn tình cảm
  {
    text: 'Và nếu có thể...',
    holdMs: 5200,
    fontStyle: 'sans',
    scale: 1.22,
    dissolveForce: 0.85,
  },
  {
    text: 'Tớ mong mình vẫn sẽ được đồng hành\ncùng cậu trong thật nhiều ngày sắp tới.',
    holdMs: 7200,
    fontStyle: 'sans',
    scale: 0.94,
    dissolveForce: 1.05,
  },
  {
    text: 'Cảm ơn vì đã xuất hiện\ntrong năm vừa qua của tớ.',
    holdMs: 6600,
    fontStyle: 'sans',
    scale: 1.04,
    dissolveForce: 1.12,
  },

  // Kết thúc
  {
    text: 'Happy New Year!',
    holdMs: 5600,
    fontStyle: 'sans',
    scale: 1.26,
    dissolveForce: 1.25,
  },
  {
    text: 'Chúc mừng năm mới,\ncô gái đặc biệt của tớ.',
    holdMs: 6800,
    fontStyle: 'sans',
    scale: 1.08,
    dissolveForce: 1.15,
  },
];

export const FINALE: FinaleContent = {
  headline: 'HAPPY\nNEW YEAR',
  subtitle: 'Another year, another thousand reasons to smile.',
  buttonLabel: 'A LITTLE MESSAGE FOR YOU',
  replayLabel: 'Xem lại từ đầu',
};

export const PERSONAL_LETTER: LetterContent = {
  eyebrow: 'Gửi người đặc biệt nhất',
  title: 'Một lá thư nhỏ cho năm mới',
  salutation: 'Cậu ơi,',
  paragraphs: [
    'Nếu có một điều nhỏ bé nhất tớ muốn gửi vào khoảnh khắc giao mùa này, thì đó là lời cảm ơn — cảm ơn vì cậu đã hiện diện, dịu dàng và chân thành trong suốt những ngày vừa qua.',
    'Một năm mới mở ra không cần phải quá ồn ào hay rực rỡ. Tớ chỉ mong những buổi sáng của cậu nhẹ nhàng hơn, những lúc mệt mỏi cậu luôn tìm được một góc bình yên để tựa vào, và mọi giấc mơ cậu ấp ủ đều từ từ nở hoa theo cách đẹp nhất.',
    'Giữa hàng triệu hạt sáng trong đêm nay, tớ chỉ muốn chúc cậu thật nhiều nụ cười. Và nếu năm mới này còn dành sẵn những điều bất ngờ dịu dàng nào đó, hy vọng tớ vẫn sẽ được ở đây, cùng cậu đi qua từng mùa.',
  ],
  closing: 'Chúc mừng năm mới, cô gái đặc biệt của tớ.',
  signature: 'Luôn thương cậu.',
  dateLabel: 'Đêm giao thừa',
};
