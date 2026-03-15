/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  Compass, 
  BookOpen, 
  Camera, 
  GraduationCap, 
  User as UserIcon,
  Search,
  ChevronRight,
  MapPin,
  Calendar,
  LogOut,
  Plus,
  X,
  CheckCircle2,
  AlertCircle,
  Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  User
} from 'firebase/auth';
import { 
  collection, 
  query, 
  onSnapshot, 
  addDoc, 
  doc, 
  getDoc,
  setDoc,
  serverTimestamp,
  orderBy,
  limit,
  getDocs
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { Rock, Find, QuizQuestion, UserProfile, RockType } from './types';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Components ---

const Button = ({ 
  children, 
  className, 
  variant = 'primary', 
  ...props 
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'outline' | 'ghost' }) => {
  const variants = {
    primary: 'bg-[#8B5E3C] text-white hover:bg-[#724d31]',
    secondary: 'bg-[#4A5D4E] text-white hover:bg-[#3d4d41]',
    outline: 'border-2 border-[#8B5E3C] text-[#8B5E3C] hover:bg-[#8B5E3C] hover:text-white',
    ghost: 'text-[#4B5563] hover:bg-gray-100',
  };

  return (
    <button 
      className={cn(
        'px-4 py-2 rounded-xl font-medium transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
};

const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn('bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden', className)}>
    {children}
  </div>
);

// --- Error Handling ---

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<'guide' | 'finds' | 'quiz' | 'profile'>('guide');
  const [rocks, setRocks] = useState<Rock[]>([]);
  const [finds, setFinds] = useState<Find[]>([]);
  const [quizzes, setQuizzes] = useState<QuizQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRock, setSelectedRock] = useState<Rock | null>(null);
  const [isLoggingFind, setIsLoggingFind] = useState(false);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            setUserProfile({ uid: firebaseUser.uid, ...userDoc.data() } as UserProfile);
          } else {
            const newProfile: UserProfile = {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName,
              email: firebaseUser.email,
              photoURL: firebaseUser.photoURL,
              role: 'user'
            };
            await setDoc(doc(db, 'users', firebaseUser.uid), newProfile);
            setUserProfile(newProfile);
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
        }
      } else {
        setUserProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Data Listeners
  useEffect(() => {
    // Rocks
    const qRocks = query(collection(db, 'rocks'), orderBy('name'));
    const unsubRocks = onSnapshot(qRocks, (snapshot) => {
      setRocks(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Rock)));
    });

    // Quizzes
    const qQuizzes = query(collection(db, 'quizzes'));
    const unsubQuizzes = onSnapshot(qQuizzes, (snapshot) => {
      setQuizzes(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as QuizQuestion)));
    });

    return () => {
      unsubRocks();
      unsubQuizzes();
    };
  }, []);

  // Finds Listener (User specific)
  useEffect(() => {
    if (!user) {
      setFinds([]);
      return;
    }
    const qFinds = query(collection(db, 'finds'), orderBy('date', 'desc'));
    const unsubFinds = onSnapshot(qFinds, (snapshot) => {
      const allFinds = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Find));
      setFinds(allFinds.filter(f => f.userId === user.uid));
    });
    return unsubFinds;
  }, [user]);

  const handleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Login failed', error);
    }
  };

  const handleLogout = () => signOut(auth);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3F4F6] flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-[#8B5E3C] border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-[#4B5563] font-medium">Loading GeoGuide...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F3F4F6] flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full text-center space-y-8">
          <div className="flex justify-center">
            <div className="w-24 h-24 bg-[#4A5D4E] rounded-3xl flex items-center justify-center shadow-lg transform rotate-12">
              <Compass className="w-12 h-12 text-white" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-4xl font-bold text-[#1F2937]">GeoGuide</h1>
            <p className="text-[#4B5563] text-lg">Your companion for exploring the Earth's treasures.</p>
          </div>
          <Button onClick={handleLogin} className="w-full py-4 text-lg">
            Sign in with Google to Start
          </Button>
          <p className="text-xs text-[#9CA3AF]">Explore, identify, and log your geological finds.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F4F6] pb-24">
      {/* Header */}
      <header className="bg-white border-b border-gray-100 sticky top-0 z-30 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-[#4A5D4E] rounded-xl flex items-center justify-center">
            <Compass className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-xl font-bold text-[#1F2937]">GeoGuide</h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-[#4B5563] hidden sm:block">
            Hi, {user.displayName?.split(' ')[0]}
          </span>
          <img 
            src={user.photoURL || ''} 
            alt="Profile" 
            className="w-8 h-8 rounded-full border border-gray-200"
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-2xl mx-auto p-6">
        <AnimatePresence mode="wait">
          {activeTab === 'guide' && (
            <motion.div
              key="guide"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input 
                  type="text" 
                  placeholder="Search rocks, minerals..." 
                  className="w-full bg-white border border-gray-200 rounded-2xl py-3 pl-12 pr-4 focus:outline-none focus:ring-2 focus:ring-[#8B5E3C]/20 transition-all"
                />
              </div>

              <div className="grid grid-cols-1 gap-4">
                {rocks.length === 0 ? (
                  <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-300">
                    <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500">The guide is currently being updated.</p>
                    {userProfile?.role === 'admin' && (
                      <div className="flex flex-col gap-2 mt-4">
                        <Button variant="outline" onClick={() => seedRocks()}>
                          Seed Rocks
                        </Button>
                        <Button variant="outline" onClick={() => seedQuizzes()}>
                          Seed Quizzes
                        </Button>
                      </div>
                    )}
                  </div>
                ) : (
                  rocks.map(rock => (
                    <Card key={rock.id} className="cursor-pointer hover:shadow-md transition-shadow" >
                      <div className="flex p-4 gap-4" onClick={() => setSelectedRock(rock)}>
                        <div className="w-24 h-24 bg-gray-100 rounded-xl overflow-hidden flex-shrink-0">
                          {rock.imageUrl ? (
                            <img src={rock.imageUrl} alt={rock.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-gray-300">
                              <Info className="w-8 h-8" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between">
                            <div>
                              <h3 className="font-bold text-lg text-[#1F2937] truncate">{rock.name}</h3>
                              <span className={cn(
                                "text-xs px-2 py-0.5 rounded-full font-medium",
                                rock.type === 'Igneous' && "bg-orange-100 text-orange-700",
                                rock.type === 'Sedimentary' && "bg-yellow-100 text-yellow-700",
                                rock.type === 'Metamorphic' && "bg-purple-100 text-purple-700",
                                rock.type === 'Mineral' && "bg-blue-100 text-blue-700",
                              )}>
                                {rock.type}
                              </span>
                            </div>
                            <ChevronRight className="w-5 h-5 text-gray-400" />
                          </div>
                          <p className="text-sm text-gray-500 mt-2 line-clamp-2">{rock.description}</p>
                        </div>
                      </div>
                    </Card>
                  ))
                )}
              </div>
            </motion.div>
          )}

          {activeTab === 'finds' && (
            <motion.div
              key="finds"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold text-[#1F2937]">My Finds</h2>
                <Button onClick={() => setIsLoggingFind(true)} className="rounded-full w-10 h-10 p-0">
                  <Plus className="w-6 h-6" />
                </Button>
              </div>

              {finds.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-gray-300">
                  <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Camera className="w-8 h-8 text-gray-300" />
                  </div>
                  <h3 className="text-lg font-medium text-gray-900">No finds yet</h3>
                  <p className="text-gray-500 max-w-xs mx-auto mt-1">Start logging your geological discoveries in the field!</p>
                  <Button variant="outline" className="mt-6" onClick={() => setIsLoggingFind(true)}>
                    Log Your First Find
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {finds.map(find => (
                    <Card key={find.id}>
                      <div className="p-4 flex gap-4">
                        <div className="w-20 h-20 bg-gray-100 rounded-xl overflow-hidden flex-shrink-0">
                          {find.photoUrl ? (
                            <img src={find.photoUrl} alt={find.rockName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-gray-300">
                              <Camera className="w-6 h-6" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1">
                          <h3 className="font-bold text-gray-900">{find.rockName}</h3>
                          <div className="flex items-center gap-3 text-xs text-gray-500 mt-1">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {new Date(find.date).toLocaleDateString()}
                            </span>
                            {find.location && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3 h-3" />
                                {find.location.address || 'Location saved'}
                              </span>
                            )}
                          </div>
                          {find.notes && <p className="text-sm text-gray-600 mt-2 line-clamp-2">{find.notes}</p>}
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'quiz' && (
            <motion.div
              key="quiz"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="bg-[#4A5D4E] rounded-3xl p-8 text-white relative overflow-hidden">
                <div className="relative z-10">
                  <h2 className="text-2xl font-bold mb-2">Geo Challenge</h2>
                  <p className="text-white/80 mb-6">Test your knowledge of rocks and minerals.</p>
                  <Button variant="primary" className="bg-white text-[#4A5D4E] hover:bg-white/90">
                    Start Daily Quiz
                  </Button>
                </div>
                <GraduationCap className="absolute -right-4 -bottom-4 w-32 h-32 text-white/10" />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <Card className="p-4 text-center">
                  <div className="text-2xl font-bold text-[#8B5E3C]">12</div>
                  <div className="text-xs text-gray-500 uppercase tracking-wider font-bold">Quizzes Done</div>
                </Card>
                <Card className="p-4 text-center">
                  <div className="text-2xl font-bold text-[#4A5D4E]">85%</div>
                  <div className="text-xs text-gray-500 uppercase tracking-wider font-bold">Avg. Score</div>
                </Card>
              </div>
            </motion.div>
          )}

          {activeTab === 'profile' && (
            <motion.div
              key="profile"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="text-center space-y-4">
                <div className="relative inline-block">
                  <img src={user.photoURL || ''} alt="Profile" className="w-24 h-24 rounded-full border-4 border-white shadow-md mx-auto" />
                  <div className="absolute bottom-0 right-0 w-8 h-8 bg-[#8B5E3C] rounded-full flex items-center justify-center text-white border-2 border-white">
                    <UserIcon className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-gray-900">{user.displayName}</h2>
                  <p className="text-gray-500">{user.email}</p>
                </div>
              </div>

              <div className="space-y-2">
                <Button variant="ghost" className="w-full justify-start py-4" onClick={() => {}}>
                  <BookOpen className="w-5 h-5" />
                  My Collection
                </Button>
                <Button variant="ghost" className="w-full justify-start py-4" onClick={() => {}}>
                  <MapPin className="w-5 h-5" />
                  Saved Locations
                </Button>
                <Button variant="ghost" className="w-full justify-start py-4 text-red-600 hover:bg-red-50" onClick={handleLogout}>
                  <LogOut className="w-5 h-5" />
                  Sign Out
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-6 py-3 z-40">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <NavButton 
            active={activeTab === 'guide'} 
            onClick={() => setActiveTab('guide')} 
            icon={<BookOpen className="w-6 h-6" />} 
            label="Guide" 
          />
          <NavButton 
            active={activeTab === 'finds'} 
            onClick={() => setActiveTab('finds')} 
            icon={<Camera className="w-6 h-6" />} 
            label="Finds" 
          />
          <NavButton 
            active={activeTab === 'quiz'} 
            onClick={() => setActiveTab('quiz')} 
            icon={<GraduationCap className="w-6 h-6" />} 
            label="Learn" 
          />
          <NavButton 
            active={activeTab === 'profile'} 
            onClick={() => setActiveTab('profile')} 
            icon={<UserIcon className="w-6 h-6" />} 
            label="Profile" 
          />
        </div>
      </nav>

      {/* Rock Detail Modal */}
      <AnimatePresence>
        {selectedRock && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setSelectedRock(null)}
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              className="relative bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="h-64 bg-gray-200 relative">
                {selectedRock.imageUrl ? (
                  <img src={selectedRock.imageUrl} alt={selectedRock.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-400">
                    <Info className="w-16 h-16" />
                  </div>
                )}
                <button 
                  onClick={() => setSelectedRock(null)}
                  className="absolute top-4 right-4 w-10 h-10 bg-black/20 backdrop-blur-md rounded-full flex items-center justify-center text-white hover:bg-black/40 transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
              <div className="p-8 overflow-y-auto">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-3xl font-bold text-gray-900">{selectedRock.name}</h2>
                  <span className={cn(
                    "px-3 py-1 rounded-full text-sm font-bold",
                    selectedRock.type === 'Igneous' && "bg-orange-100 text-orange-700",
                    selectedRock.type === 'Sedimentary' && "bg-yellow-100 text-yellow-700",
                    selectedRock.type === 'Metamorphic' && "bg-purple-100 text-purple-700",
                    selectedRock.type === 'Mineral' && "bg-blue-100 text-blue-700",
                  )}>
                    {selectedRock.type}
                  </span>
                </div>
                
                <div className="space-y-6">
                  <section>
                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Description</h4>
                    <p className="text-gray-700 leading-relaxed">{selectedRock.description}</p>
                  </section>

                  <div className="grid grid-cols-2 gap-4">
                    {selectedRock.hardness && (
                      <div className="bg-gray-50 p-3 rounded-xl">
                        <div className="text-xs text-gray-400 font-bold uppercase">Hardness</div>
                        <div className="font-bold text-gray-900">{selectedRock.hardness}</div>
                      </div>
                    )}
                    {selectedRock.color && (
                      <div className="bg-gray-50 p-3 rounded-xl">
                        <div className="text-xs text-gray-400 font-bold uppercase">Color</div>
                        <div className="font-bold text-gray-900">{selectedRock.color}</div>
                      </div>
                    )}
                    {selectedRock.streak && (
                      <div className="bg-gray-50 p-3 rounded-xl">
                        <div className="text-xs text-gray-400 font-bold uppercase">Streak</div>
                        <div className="font-bold text-gray-900">{selectedRock.streak}</div>
                      </div>
                    )}
                    {selectedRock.luster && (
                      <div className="bg-gray-50 p-3 rounded-xl">
                        <div className="text-xs text-gray-400 font-bold uppercase">Luster</div>
                        <div className="font-bold text-gray-900">{selectedRock.luster}</div>
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="mt-8">
                  <Button className="w-full py-4 rounded-2xl" onClick={() => {
                    setIsLoggingFind(true);
                    setSelectedRock(null);
                  }}>
                    Log a Find of this Rock
                  </Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Log Find Modal */}
      <AnimatePresence>
        {isLoggingFind && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setIsLoggingFind(false)}
            />
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                <h2 className="text-xl font-bold text-gray-900">Log New Find</h2>
                <button onClick={() => setIsLoggingFind(false)} className="text-gray-400 hover:text-gray-600">
                  <X className="w-6 h-6" />
                </button>
              </div>
              <form className="p-6 space-y-4" onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const newFind = {
                  userId: user.uid,
                  rockName: formData.get('rockName') as string,
                  date: new Date().toISOString(),
                  notes: formData.get('notes') as string,
                  photoUrl: `https://picsum.photos/seed/${Math.random()}/800/600`, // Placeholder for photo
                  location: {
                    latitude: 0,
                    longitude: 0,
                    address: 'Current Location'
                  }
                };
                try {
                  await addDoc(collection(db, 'finds'), newFind);
                } catch (error) {
                  handleFirestoreError(error, OperationType.CREATE, 'finds');
                }
                setIsLoggingFind(false);
              }}>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">What did you find?</label>
                  <input 
                    name="rockName"
                    required
                    type="text" 
                    placeholder="e.g. Quartz, Granite..." 
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-[#8B5E3C]/20"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">Notes</label>
                  <textarea 
                    name="notes"
                    rows={3}
                    placeholder="Describe the environment, size, etc." 
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-[#8B5E3C]/20"
                  />
                </div>
                <div className="bg-gray-50 p-4 rounded-xl border border-dashed border-gray-300 flex flex-col items-center justify-center gap-2 cursor-pointer hover:bg-gray-100 transition-colors">
                  <Camera className="w-8 h-8 text-gray-400" />
                  <span className="text-sm font-medium text-gray-500">Add Photo</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-500 bg-gray-50 p-3 rounded-xl">
                  <MapPin className="w-4 h-4 text-[#4A5D4E]" />
                  <span>Location will be automatically saved</span>
                </div>
                <Button type="submit" className="w-full py-4 mt-4">
                  Save Find
                </Button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );

  async function seedRocks() {
    const initialRocks = [
      {
        name: "Granite",
        type: "Igneous",
        description: "A coarse-grained, light-colored igneous rock that forms from the slow crystallization of magma below Earth's surface. It is composed mainly of quartz and feldspar.",
        hardness: "6-7",
        color: "Pink, gray, white",
        luster: "Vitreous",
        imageUrl: "https://picsum.photos/seed/granite/800/600"
      },
      {
        name: "Basalt",
        type: "Igneous",
        description: "A dark-colored, fine-grained, igneous rock composed mainly of plagioclase and pyroxene minerals. It most commonly forms as an extrusive rock, such as a lava flow.",
        hardness: "6",
        color: "Black, dark gray",
        luster: "Dull",
        imageUrl: "https://picsum.photos/seed/basalt/800/600"
      },
      {
        name: "Sandstone",
        type: "Sedimentary",
        description: "A sedimentary rock composed of sand-size grains of mineral, rock, or organic material. It also contains a cementing material that binds the sand grains together.",
        hardness: "6-7",
        color: "Tan, brown, yellow, red",
        luster: "Dull",
        imageUrl: "https://picsum.photos/seed/sandstone/800/600"
      },
      {
        name: "Quartz",
        type: "Mineral",
        description: "One of the most abundant minerals in the Earth's continental crust. It is made up of a continuous framework of SiO4 silicon-oxygen tetrahedra.",
        hardness: "7",
        color: "Colorless, white, purple, pink",
        streak: "White",
        luster: "Vitreous",
        imageUrl: "https://picsum.photos/seed/quartz/800/600"
      }
    ];

    for (const rock of initialRocks) {
      await addDoc(collection(db, 'rocks'), rock);
    }
  }

  async function seedQuizzes() {
    const initialQuizzes = [
      {
        question: "Which type of rock is formed from the cooling of magma or lava?",
        options: ["Sedimentary", "Metamorphic", "Igneous", "Mineral"],
        correctAnswer: "Igneous",
        explanation: "Igneous rocks form when molten rock (magma or lava) cools and solidifies."
      },
      {
        question: "What is the hardest mineral on the Mohs scale?",
        options: ["Quartz", "Diamond", "Topaz", "Corundum"],
        correctAnswer: "Diamond",
        explanation: "Diamond is the hardest known natural mineral, with a rating of 10 on the Mohs scale."
      },
      {
        question: "Which rock is a common example of a sedimentary rock?",
        options: ["Basalt", "Marble", "Sandstone", "Obsidian"],
        correctAnswer: "Sandstone",
        explanation: "Sandstone is formed from the accumulation of sand-sized grains, making it a sedimentary rock."
      }
    ];

    for (const quiz of initialQuizzes) {
      await addDoc(collection(db, 'quizzes'), quiz);
    }
  }
}

function NavButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-1 transition-all",
        active ? "text-[#8B5E3C]" : "text-gray-400 hover:text-gray-600"
      )}
    >
      <div className={cn(
        "p-1 rounded-xl transition-all",
        active && "bg-[#8B5E3C]/10"
      )}>
        {icon}
      </div>
      <span className="text-[10px] font-bold uppercase tracking-wider">{label}</span>
    </button>
  );
}
