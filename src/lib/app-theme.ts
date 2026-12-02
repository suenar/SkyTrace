export const themeColors = [
  { id: 'pine', name: '松绿' },
  { id: 'ocean', name: '海蓝' },
  { id: 'plum', name: '梅紫' },
  { id: 'amber', name: '琥珀' },
] as const;

export type ThemeColor = (typeof themeColors)[number]['id'];
export type ThemeMode = 'light' | 'dark';
type Palette = {
  page: string;
  paper: string;
  surface: string;
  ink: string;
  muted: string;
  border: string;
  accent: string;
  'accent-hover': string;
  'accent-on': string;
};

export const appThemes: Record<
  ThemeColor,
  Record<ThemeMode, Palette> & { hero: [string, string] }
> = {
  pine: {
    light: {
      page: '#f1f5ee',
      paper: '#fbfdf9',
      surface: '#e8efe5',
      ink: '#203a31',
      muted: '#526a5b',
      border: '#cbd9cb',
      accent: '#174f43',
      'accent-hover': '#226653',
      'accent-on': '#ffffff',
    },
    dark: {
      page: '#101c18',
      paper: '#192924',
      surface: '#233831',
      ink: '#e1eee7',
      muted: '#adbfaf',
      border: '#385045',
      accent: '#8bceb1',
      'accent-hover': '#a2dec4',
      'accent-on': '#102b21',
    },
    hero: ['#102f29', '#204b3d'],
  },
  ocean: {
    light: {
      page: '#eaf1fa',
      paper: '#f7faff',
      surface: '#e4edf9',
      ink: '#1c3858',
      muted: '#475f7e',
      border: '#c0d0e7',
      accent: '#29548b',
      'accent-hover': '#3468a7',
      'accent-on': '#ffffff',
    },
    dark: {
      page: '#101927',
      paper: '#18263a',
      surface: '#23354e',
      ink: '#e3edfd',
      muted: '#adc1de',
      border: '#354b69',
      accent: '#a1c8ff',
      'accent-hover': '#bfd9fd',
      'accent-on': '#132744',
    },
    hero: ['#172e4a', '#274e7c'],
  },
  plum: {
    light: {
      page: '#f2eaf6',
      paper: '#fcf8fd',
      surface: '#ede2f2',
      ink: '#41294b',
      muted: '#695273',
      border: '#d9c4e1',
      accent: '#743e70',
      'accent-hover': '#874a83',
      'accent-on': '#ffffff',
    },
    dark: {
      page: '#211726',
      paper: '#2e2137',
      surface: '#3d2d48',
      ink: '#f0e5f6',
      muted: '#cfbdd7',
      border: '#594665',
      accent: '#e3b6df',
      'accent-hover': '#f0cbed',
      'accent-on': '#362033',
    },
    hero: ['#352139', '#5c385e'],
  },
  amber: {
    light: {
      page: '#faefdf',
      paper: '#fffbf3',
      surface: '#f6e6d0',
      ink: '#4b3020',
      muted: '#735237',
      border: '#dfc5a7',
      accent: '#8c501c',
      'accent-hover': '#a05e24',
      'accent-on': '#ffffff',
    },
    dark: {
      page: '#23180f',
      paper: '#312218',
      surface: '#423023',
      ink: '#f6e7d8',
      muted: '#d8bea5',
      border: '#5d4534',
      accent: '#f1ba84',
      'accent-hover': '#f8cfaa',
      'accent-on': '#382312',
    },
    hero: ['#3c2718', '#6b4425'],
  },
};
