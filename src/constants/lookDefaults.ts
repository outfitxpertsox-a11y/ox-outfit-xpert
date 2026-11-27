import { ShopTheLookItem } from '../types';

export const DEFAULT_LOOKS: ShopTheLookItem[] = [
  {
    id: 'look-noir-gurkha',
    name: 'THE NOIR GURKHA ENSEMBLE',
    imageUrl: 'https://images.unsplash.com/photo-1617137984095-74e4e5e3613f?q=80&w=1200&auto=format&fit=crop',
    shirtProductId: 'prod-1791952893566', // BLACK SATIN SHIIRT (or first available black shirt)
    trouserProductId: 'prod-1791960351239', // BLACK ITALIAN GURKHA
    displayOrder: 1,
    visible: true,
    description: 'Lustrous satin evening drape paired with high-waisted pleated Italian Gurkha trousers.',
    createdAt: '2026-10-20T00:00:00.000Z',
    updatedAt: '2026-10-20T00:00:00.000Z',
  },
  {
    id: 'look-mediterranean-resort',
    name: 'THE MEDITERRANEAN RESORT LOOK',
    imageUrl: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?q=80&w=1200&auto=format&fit=crop',
    shirtProductId: 'prod-1791951898911', // OFF WHITE PRINTED SHIRT
    trouserProductId: 'prod-1791960568052', // BEIGE ANKLE FIT TROUSERS
    displayOrder: 2,
    visible: true,
    description: 'Breezy off-white botanical printed shirt balanced with structured tailored ankle-fit trousers.',
    createdAt: '2026-10-20T00:00:00.000Z',
    updatedAt: '2026-10-20T00:00:00.000Z',
  },
  {
    id: 'look-terracotta-autumn',
    name: 'THE EARTHY TERRACOTTA LOOK',
    imageUrl: 'https://images.unsplash.com/photo-1594938298603-c8148c4dae35?q=80&w=1200&auto=format&fit=crop',
    shirtProductId: 'prod-1791951675264', // BROWN PRINTED SHIRT
    trouserProductId: 'prod-1791960296668', // RUST BROWN ITALIAN GURKHA
    displayOrder: 3,
    visible: true,
    description: 'Warm earth tones combining a printed camp-collar silhouette with artisanal rust brown Gurkhas.',
    createdAt: '2026-10-20T00:00:00.000Z',
    updatedAt: '2026-10-20T00:00:00.000Z',
  },
];
