export type RockType = 'Igneous' | 'Sedimentary' | 'Metamorphic' | 'Mineral';

export interface Rock {
  id: string;
  name: string;
  type: RockType;
  description: string;
  hardness?: string;
  color?: string;
  streak?: string;
  luster?: string;
  imageUrl?: string;
}

export interface Location {
  latitude: number;
  longitude: number;
  address?: string;
}

export interface Find {
  id: string;
  userId: string;
  rockName: string;
  date: string;
  location?: Location;
  notes?: string;
  photoUrl?: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation?: string;
}

export interface UserProfile {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  role: 'user' | 'admin';
}
