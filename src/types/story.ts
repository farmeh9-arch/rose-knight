export type SceneId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface UserStoryData {
  sessionId: string;
  name: string;
  birthdate: string;
  phone: string;
}

export interface SceneVisualConfig {
  id: Exclude<SceneId, 8>;
  imageSrc: string;
  imageAlt: string;
  emberIntensity: number;
  dustIntensity: number;
  rainVisible: boolean;
}

export const SCENE_VISUALS: Record<Exclude<SceneId, 8>, SceneVisualConfig> = {
  1: {
    id: 1,
    imageSrc: '/images/scene-1-gates.webp',
    imageAlt: 'دروازه‌های گشوده قلعه در شب مهتابی با بوته‌های رز سرخ و نور گرم قصر',
    emberIntensity: 0.45,
    dustIntensity: 0.72,
    rainVisible: true,
  },
  2: {
    id: 2,
    imageSrc: '/images/scene-2-library.webp',
    imageAlt: 'کتابخانه باشکوه باروک با شومینه فروزان، قفسه کتاب‌های کهن و صندلی مخمل سرخ',
    emberIntensity: 0.88,
    dustIntensity: 0.78,
    rainVisible: false,
  },
  3: {
    id: 3,
    imageSrc: '/images/scene-3-knight.webp',
    imageAlt: 'پرتره شوالیه رز با زره زرین‌دوزی‌شده، شنل مخمل سرخ و چشمان مهربان در نور شمع',
    emberIntensity: 0.92,
    dustIntensity: 0.76,
    rainVisible: false,
  },
  4: {
    id: 4,
    imageSrc: '/images/scene-2-library.webp',
    imageAlt: 'نمای کتابخانه سلطنتی شوالیه رز با شمع‌های افروخته و آتش شومینه',
    emberIntensity: 0.7,
    dustIntensity: 0.85,
    rainVisible: false,
  },
  5: {
    id: 5,
    imageSrc: '/images/scene-5-healing.webp',
    imageAlt: 'شوالیه رز در حال بستن پارچه سفید بر زخم دست مسافر در کنار شمع و گل رز سرخ',
    emberIntensity: 0.88,
    dustIntensity: 0.74,
    rainVisible: false,
  },
  6: {
    id: 6,
    imageSrc: '/images/scene-7-letter.webp',
    imageAlt: 'شوالیه رز با پاکت کاغذ کاهی مهر و موم شده با موم سرخ و نشان گل رز',
    emberIntensity: 0.48,
    dustIntensity: 0.82,
    rainVisible: false,
  },
  7: {
    id: 7,
    imageSrc: '/images/scene-7-letter.webp',
    imageAlt: 'شوالیه رز در حال تقدیم پاکت نامه موم‌خورده با احترام و لبخند',
    emberIntensity: 0.68,
    dustIntensity: 0.78,
    rainVisible: false,
  },
  9: {
    id: 9,
    imageSrc: '/images/scene-3-knight.webp',
    imageAlt: 'شوالیه رز با زره زرین و شنل مخمل سرخ در استقبال از عضو جدید خانواده شوالیه رز',
    emberIntensity: 0.85,
    dustIntensity: 0.8,
    rainVisible: false,
  },
};

export const PRELOAD_SCENE_URLS: string[] = [
  SCENE_VISUALS[2].imageSrc,
  SCENE_VISUALS[3].imageSrc,
  SCENE_VISUALS[5].imageSrc,
  SCENE_VISUALS[7].imageSrc,
  SCENE_VISUALS[1].imageSrc,
];
