import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { 
  Play, Pause, Volume2, VolumeX, RotateCcw, 
  Settings, Subtitles, Languages, BookOpen, User, 
  UploadCloud, Trash2, Clock, Compass, HelpCircle, 
  Send, CheckCircle2, LogOut, ChevronRight, GraduationCap,
  Sparkles, Award, BarChart3, AlertCircle, RefreshCw, KeyRound, Film
} from 'lucide-react';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, 
  Tooltip, Cell, PieChart, Pie
} from 'recharts';

const API_BASE = "http://localhost:8000";

function App() {
  // Auth State
  const [token, setToken] = useState(localStorage.getItem('edtech_token') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('edtech_user') || 'null'));
  const [authMode, setAuthMode] = useState('login'); // 'login' or 'register'
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '', preferred_language: 'en' });
  const [authError, setAuthError] = useState('');
  const [showAuth, setShowAuth] = useState(false);
  const [previewStep, setPreviewStep] = useState(0);

  // App Navigation
  const [activeTab, setActiveTab] = useState('Courses');
  
  // Custom API Key for Grok RAG
  const [geminiKey, setGeminiKey] = useState(localStorage.getItem('trilingo_gemini_key') || '');
  const [showKeyInput, setShowKeyInput] = useState(false);

  // Courses & Learning State
  const [courses, setCourses] = useState([]);
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [activeVideo, setActiveVideo] = useState(null);
  const [doubtText, setDoubtText] = useState('');
  const [doubtsHistory, setDoubtsHistory] = useState([]);
  const [tutorLoading, setTutorLoading] = useState(false);

  // Student Custom Video Upload State
  const [customVideos, setCustomVideos] = useState([]);
  const [customUploadForm, setCustomUploadForm] = useState({ title: '', description: '', target_lang: 'ta' });
  const [customUploadFile, setCustomUploadFile] = useState(null);
  const [customUploading, setCustomUploading] = useState(false);

  // Admin Upload State
  const [adminCourses, setAdminCourses] = useState([]);
  const [uploadForm, setUploadForm] = useState({ course_id: '', title: '', description: '', order_index: 1 });
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [newCourseForm, setNewCourseForm] = useState({ title: '', description: '', instructor: '', category: '', difficulty: 'Beginner', thumbnail_url: '' });

  // Custom Video Player Settings
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  
  // Custom Video Player Tracks
  const [selectedSubtitle, setSelectedSubtitle] = useState('none');
  const [selectedAudioTrack, setSelectedAudioTrack] = useState('en'); // 'en', 'hi', 'ta', 'es'
  const [subtitlesVisible, setSubtitlesVisible] = useState(true);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);

  // Refs for Synced Player
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const chatBottomRef = useRef(null);

  // Axios Authorization Config
  const authConfig = () => {
    const headers = {
      Authorization: `Bearer ${token}`
    };
    if (geminiKey) {
      headers['X-Gemini-Key'] = geminiKey;
    }
    return { headers };
  };

  // ---------------------------------------------------------------------------
  // Load / Setup Data
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (token) {
      fetchCourses();
      fetchCustomVideos();
      fetchJobs();
      const jobInterval = setInterval(() => {
        fetchJobs();
        fetchCustomVideos();
      }, 5000);
      return () => clearInterval(jobInterval);
    }
  }, [token]);

  useEffect(() => {
    if (activeVideo) {
      fetchDoubtHistory(activeVideo.id);
      // Reset video controls
      setIsPlaying(false);
      setCurrentTime(0);
      setSelectedAudioTrack('en');
      setSelectedSubtitle('none');
    }
  }, [activeVideo]);

  // Sync scroll on chat panel
  useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [doubtsHistory]);

  // Landing Page Mock Player preview timing
  useEffect(() => {
    const interval = setInterval(() => {
      setPreviewStep(prev => (prev + 1) % 4);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  const fetchCourses = async () => {
    try {
      const res = await axios.get(`${API_BASE}/api/courses`);
      setCourses(res.data);
      if (user?.role === 'admin') {
        setAdminCourses(res.data);
      }
    } catch (err) {
      console.error("Error fetching courses", err);
    }
  };

  const fetchCustomVideos = async () => {
    try {
      const res = await axios.get(`${API_BASE}/api/videos/custom`, authConfig());
      setCustomVideos(res.data);
    } catch (err) {
      console.error("Error fetching custom videos", err);
    }
  };

  const fetchJobs = async () => {
    try {
      const res = await axios.get(`${API_BASE}/api/jobs`, authConfig());
      setJobs(res.data);
    } catch (err) {
      console.error("Error fetching jobs", err);
    }
  };

  const fetchDoubtHistory = async (videoId) => {
    try {
      const res = await axios.get(`${API_BASE}/api/tutor/history/${videoId}`, authConfig());
      setDoubtsHistory(res.data);
    } catch (err) {
      console.error("Error fetching doubt history", err);
    }
  };

  // Save API key
  const handleSaveApiKey = (val) => {
    setGeminiKey(val);
    localStorage.setItem('trilingo_gemini_key', val);
  };

  // ---------------------------------------------------------------------------
  // User Authentication Handlers
  // ---------------------------------------------------------------------------
  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      if (authMode === 'login') {
        const res = await axios.post(`${API_BASE}/api/auth/login`, {
          email: authForm.email,
          password: authForm.password
        });
        saveAuth(res.data);
      } else {
        const res = await axios.post(`${API_BASE}/api/auth/register`, authForm);
        saveAuth(res.data);
      }
    } catch (err) {
      setAuthError(err.response?.data?.detail || "Authentication Failed. Ensure Backend is online.");
    }
  };

  const saveAuth = (data) => {
    localStorage.setItem('edtech_token', data.access_token);
    localStorage.setItem('edtech_user', JSON.stringify(data.user));
    setToken(data.access_token);
    setUser(data.user);
    // Clear forms
    setAuthForm({ name: '', email: '', password: '', preferred_language: 'en' });
  };

  const handleLogout = () => {
    localStorage.removeItem('edtech_token');
    localStorage.removeItem('edtech_user');
    setToken('');
    setUser(null);
    setSelectedCourse(null);
    setActiveVideo(null);
    setActiveTab('Courses');
  };

  useEffect(() => {
    const interceptor = axios.interceptors.response.use(
      response => response,
      error => {
        if (error.response && error.response.status === 401) {
          handleLogout();
        }
        return Promise.reject(error);
      }
    );
    return () => {
      axios.interceptors.response.eject(interceptor);
    };
  }, []);

  const downloadVideo = (videoId) => {
    window.open(`${API_BASE}/api/videos/${videoId}/download-video?token=${token}`, "_blank");
  };

  const downloadSubtitles = (videoId, lang = 'en', format = 'vtt') => {
    const actualLang = lang === 'none' ? 'en' : lang;
    window.open(`${API_BASE}/api/videos/${videoId}/download-subtitles?lang=${actualLang}&format=${format}&token=${token}`, "_blank");
  };

  // ---------------------------------------------------------------------------
  // Admin Content Handlers
  // ---------------------------------------------------------------------------
  const handleCreateCourse = async (e) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append('title', newCourseForm.title);
    formData.append('description', newCourseForm.description);
    formData.append('instructor', newCourseForm.instructor);
    formData.append('category', newCourseForm.category);
    formData.append('difficulty', newCourseForm.difficulty);
    if (newCourseForm.thumbnail_url) {
      formData.append('thumbnail_url', newCourseForm.thumbnail_url);
    }

    try {
      await axios.post(`${API_BASE}/api/courses`, formData, authConfig());
      setNewCourseForm({ title: '', description: '', instructor: '', category: '', difficulty: 'Beginner', thumbnail_url: '' });
      fetchCourses();
      alert("Course Pathway added successfully!");
    } catch (err) {
      alert("Failed to create course.");
    }
  };

  const handleVideoUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      alert("Please choose a video file to upload");
      return;
    }
    setUploading(true);
    const formData = new FormData();
    formData.append('file', uploadFile);
    formData.append('title', uploadForm.title);
    formData.append('description', uploadForm.description);
    formData.append('order_index', uploadForm.order_index);

    try {
      await axios.post(
        `${API_BASE}/api/courses/${uploadForm.course_id}/videos`, 
        formData, 
        {
          headers: {
            ...authConfig().headers,
            'Content-Type': 'multipart/form-data'
          }
        }
      );
      setUploadForm({ course_id: '', title: '', description: '', order_index: 1 });
      setUploadFile(null);
      fetchJobs();
      alert("Video lesson upload successful! Auto-generating English, Hindi, and Tamil tracks.");
    } catch (err) {
      console.error(err);
      alert("Video upload failed. Max size is 100MB.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteJob = async (jobId) => {
    if (window.confirm("Delete this pipeline job?")) {
      try {
        await axios.delete(`${API_BASE}/api/jobs/${jobId}`, authConfig());
        fetchJobs();
      } catch (err) {
        alert("Failed to delete job");
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Student Custom Video Translation Upload Handlers
  // ---------------------------------------------------------------------------
  const handleCustomVideoUpload = async (e) => {
    e.preventDefault();
    if (!customUploadFile) {
      alert("Please choose a video file to translate");
      return;
    }
    setCustomUploading(true);
    const formData = new FormData();
    formData.append('file', customUploadFile);
    formData.append('title', customUploadForm.title);
    formData.append('description', customUploadForm.description);
    formData.append('target_lang', customUploadForm.target_lang);

    try {
      await axios.post(
        `${API_BASE}/api/videos/custom`, 
        formData, 
        {
          headers: {
            ...authConfig().headers,
            'Content-Type': 'multipart/form-data'
          }
        }
      );
      setCustomUploadForm({ title: '', description: '', target_lang: 'ta' });
      setCustomUploadFile(null);
      fetchCustomVideos();
      alert("Custom video uploaded successfully! The AI translator pipeline is now converting your video.");
      setActiveTab('Dashboard');
    } catch (err) {
      console.error(err);
      const errMsg = err.response?.data?.detail || "Upload failed. Ensure file is under 100MB.";
      alert(errMsg);
    } finally {
      setCustomUploading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Synced Multilingual Video Player Engine
  // ---------------------------------------------------------------------------
  const handlePlayToggle = () => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video) return;

    if (isPlaying) {
      video.pause();
      if (audio && selectedAudioTrack !== 'en') audio.pause();
      setIsPlaying(false);
    } else {
      video.play().catch(e => console.error("Video play error", e));
      if (audio && selectedAudioTrack !== 'en') {
        audio.play().catch(e => console.error("Audio play error", e));
      }
      setIsPlaying(true);
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);
    
    // Periodically verify audio sync if playing dubbed track
    const audio = audioRef.current;
    if (audio && selectedAudioTrack !== 'en' && !audio.paused) {
      if (Math.abs(audio.currentTime - video.currentTime) > 0.3) {
        audio.currentTime = video.currentTime;
      }
    }
  };

  const handleSeek = (e) => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video) return;
    
    const targetTime = parseFloat(e.target.value);
    video.currentTime = targetTime;
    setCurrentTime(targetTime);
    
    if (audio && selectedAudioTrack !== 'en') {
      audio.currentTime = targetTime;
    }
  };

  const handleSpeedChange = (speed) => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video) return;

    video.playbackRate = speed;
    setPlaybackSpeed(speed);
    if (audio) {
      audio.playbackRate = speed;
    }
    setShowSettingsMenu(false);
  };

  const handleVolumeChange = (e) => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video) return;

    const targetVolume = parseFloat(e.target.value);
    video.volume = targetVolume;
    setVolume(targetVolume);
    setIsMuted(targetVolume === 0);

    if (audio) {
      audio.volume = targetVolume;
    }
  };

  const handleMuteToggle = () => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video) return;

    const nextMuted = !isMuted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);

    if (audio) {
      audio.muted = nextMuted;
    }
  };

  const handleAudioTrackChange = (langCode) => {
    setSelectedAudioTrack(langCode);
    setShowSettingsMenu(false);
    
    setTimeout(() => {
      const video = videoRef.current;
      const audio = audioRef.current;
      if (!video) return;

      if (langCode === 'en') {
        video.muted = isMuted;
        if (audio) audio.pause();
      } else {
        video.muted = true; 
        if (audio) {
          audio.load();
          audio.currentTime = video.currentTime;
          audio.volume = isMuted ? 0 : volume;
          audio.playbackRate = playbackSpeed;
          if (isPlaying) {
            audio.play().catch(e => console.error("Audio switch sync error", e));
          }
        }
      }
    }, 50);
  };

  const syncAudioWithVideo = (event) => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video || !audio || selectedAudioTrack === 'en') return;

    if (event === 'seeked') {
      audio.currentTime = video.currentTime;
    } else if (event === 'pause') {
      audio.pause();
    } else if (event === 'play') {
      audio.play().catch(e => console.error(e));
    } else if (event === 'rate') {
      audio.playbackRate = video.playbackRate;
    }
  };

  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // ---------------------------------------------------------------------------
  // Grok-style RAG AI Tutor Queries
  // ---------------------------------------------------------------------------
  const handleAskTutor = async (e) => {
    e.preventDefault();
    if (!doubtText.trim() || !activeVideo) return;
    
    setTutorLoading(true);
    const question = doubtText;
    setDoubtText('');
    
    const userQuery = {
      id: `temp-${Date.now()}`,
      video_id: activeVideo.id,
      question: question,
      answer: "Tutor is analyzing details...",
      timestamp: currentTime,
      created_at: new Date().toISOString()
    };
    setDoubtsHistory(prev => [...prev, userQuery]);

    try {
      const res = await axios.post(`${API_BASE}/api/tutor/ask`, {
        video_id: activeVideo.id,
        timestamp: currentTime,
        question: question
      }, authConfig());
      
      setDoubtsHistory(prev => 
        prev.map(d => d.id === userQuery.id ? res.data : d)
      );
      
      await axios.post(`${API_BASE}/api/progress`, {
        video_id: activeVideo.id,
        watch_time: currentTime,
        completed: currentTime / duration > 0.9
      }, authConfig());
      
    } catch (err) {
      console.error(err);
      setDoubtsHistory(prev => 
        prev.map(d => d.id === userQuery.id ? { 
          ...d, 
          answer: "Error matching doubts. Please ensure your Gemini API Key is entered correctly." 
        } : d)
      );
    } finally {
      setTutorLoading(false);
    }
  };

  const seekToTimestamp = (seconds) => {
    const video = videoRef.current;
    if (video) {
      video.currentTime = seconds;
      setCurrentTime(seconds);
      const audio = audioRef.current;
      if (audio && selectedAudioTrack !== 'en') {
        audio.currentTime = seconds;
      }
      if (!isPlaying) {
        handlePlayToggle();
      }
    }
  };

  // Logo Component
  const Logo = ({ onClick }) => (
    <div 
      onClick={onClick}
      className={`flex items-center gap-3 ${onClick ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}
    >
      <div className="relative w-9 h-9 flex items-center justify-center">
        {/* Three overlapping rings for English, Hindi, Tamil */}
        <div className="absolute w-6 h-6 rounded-full border-2 border-purple-500/80 -top-0.5 -left-0.5 shadow-[0_0_8px_rgba(168,85,247,0.4)]"></div>
        <div className="absolute w-6 h-6 rounded-full border-2 border-cyan-500/80 -bottom-0.5 -right-0.5 shadow-[0_0_8px_rgba(6,182,212,0.4)]"></div>
        <div className="absolute w-6 h-6 rounded-full border-2 border-pink-500/80 -bottom-0.5 -left-0.5 shadow-[0_0_8px_rgba(236,72,153,0.4)]"></div>
      </div>
      <h1 className="text-xl font-black bg-gradient-to-r from-white via-gray-300 to-gray-400 bg-clip-text text-transparent italic tracking-wider">
        TRILINGO
      </h1>
    </div>
  );

  // ---------------------------------------------------------------------------
  // Auth Screen
  // ---------------------------------------------------------------------------
  const renderAuth = () => {
    // Array of mock subtitles and configurations for the dynamic hero preview
    const previewData = [
      {
        lang: "English (EN)",
        sub: "Master AWS, Docker, and Kubernetes to build scalable cloud architectures.",
        dub: "Original English Audio",
        color: "from-cyan-500 to-blue-500",
        shadow: "rgba(6,182,212,0.2)"
      },
      {
        lang: "Hindi (हिन्दी)",
        sub: "स्केलेबल क्लाउड आर्किटेक्चर बनाने के लिए AWS, Docker और Kubernetes में महारत हासिल करें।",
        dub: "Hindi Dubbed Audio",
        color: "from-pink-500 to-rose-500",
        shadow: "rgba(236,72,153,0.2)"
      },
      {
        lang: "Tamil (தமிழ்)",
        sub: "அளவிடக்கூடிய கிளவுட் கட்டமைப்புகளை உருவாக்க AWS, Docker மற்றும் Kubernetes-ஐ கற்றுக் கொள்ளுங்கள்.",
        dub: "Tamil Dubbed Audio",
        color: "from-purple-500 to-indigo-500",
        shadow: "rgba(168,85,247,0.2)"
      },
      {
        lang: "Tanglish (Chennai)",
        sub: "scalable cloud architecture-அ build பண்ண, நீங்க AWS, Docker அப்புறம் Kubernetes-அ master பண்ணனும்.",
        dub: "Tanglish (Chennai) Dub",
        color: "from-amber-500 to-orange-500",
        shadow: "rgba(245,158,11,0.2)"
      }
    ];

    const currentPreview = previewData[previewStep];

    return (
      <>
        <div className="min-h-screen bg-[#030303] text-gray-100 font-sans relative overflow-hidden flex flex-col justify-between selection:bg-purple-600/30 selection:text-white">
          
          {/* Glow Effects */}
          <div className="absolute top-[-10%] left-[-10%] w-[50vw] h-[50vw] bg-purple-900/10 rounded-full blur-[160px] pointer-events-none"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[50vw] h-[50vw] bg-cyan-900/10 rounded-full blur-[160px] pointer-events-none"></div>
          <div className="absolute top-[40%] left-[30%] w-[35vw] h-[35vw] bg-pink-900/5 rounded-full blur-[140px] pointer-events-none"></div>

          {/* 1. Navbar */}
          <header className="w-full max-w-7xl mx-auto px-6 py-5 flex items-center justify-between border-b border-white/5 relative z-20">
            <Logo onClick={() => { setSelectedCourse(null); setActiveVideo(null); setShowAuth(false); }} />
            
            <div className="flex items-center gap-6">
              <button 
                onClick={() => { setAuthMode('login'); setShowAuth(true); }}
                className="text-sm font-semibold text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                Log In
              </button>
              <button 
                onClick={() => { setAuthMode('register'); setShowAuth(true); }}
                className="px-4 py-2 text-xs font-black uppercase tracking-wider bg-white text-black hover:bg-gray-200 rounded-xl transition-transform active:scale-95 shadow-md shadow-white/10 cursor-pointer"
              >
                Sign Up
              </button>
            </div>
          </header>

          {/* 2. Hero Section */}
          <section className="w-full max-w-7xl mx-auto px-6 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center relative z-20 flex-1">
            
            {/* Hero text */}
            <div className="lg:col-span-6 flex flex-col gap-6 text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-purple-500/10 border border-purple-500/20 text-purple-400 rounded-full text-xs font-bold w-fit animate-pulse">
                <Sparkles size={12} />
                <span>Edge AI Localization Suite 2.0</span>
              </div>

              <h1 className="text-4xl lg:text-6xl font-black tracking-tight leading-[1.05] text-white">
                Localize Lectures.<br />
                <span className="bg-gradient-to-r from-purple-400 via-pink-400 to-cyan-400 bg-clip-text text-transparent">
                  Learn Globally.
                </span>
              </h1>

              <p className="text-gray-400 text-sm lg:text-base leading-relaxed max-w-lg">
                Trilingo translates technical courseware using segment-based Whisper transcription and Gemini NMT. Generate high-fidelity dubbed audio tracks and synced subtitles in Tamil, Hindi, Telugu, Spanish, Hinglish, or Tanglish with a single click.
              </p>

              <div className="flex items-center gap-4 mt-2">
                <button 
                  onClick={() => { setAuthMode('register'); setShowAuth(true); }}
                  className="px-6 py-3.5 bg-gradient-to-r from-purple-600 via-pink-600 to-cyan-600 hover:scale-[1.01] text-white rounded-xl font-bold shadow-lg shadow-purple-600/20 hover:shadow-purple-600/35 transition-all text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <GraduationCap size={16} />
                  <span>Start Learning Now</span>
                </button>
                <button 
                  onClick={() => { setAuthMode('login'); setShowAuth(true); }}
                  className="px-6 py-3.5 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 text-gray-300 hover:text-white rounded-xl font-bold transition-all text-sm cursor-pointer"
                >
                  Enter AI Workspace
                </button>
              </div>
            </div>

            {/* Hero interactive dynamic preview */}
            <div className="lg:col-span-6 flex items-center justify-center relative">
              
              {/* Background glowing circle for preview */}
              <div className="absolute inset-0 bg-gradient-to-tr from-purple-600/5 to-cyan-600/5 rounded-3xl blur-2xl pointer-events-none"></div>
              
              {/* Mock Player */}
              <div className="w-full max-w-lg glass-panel p-4 rounded-3xl border border-white/10 shadow-2xl relative overflow-hidden flex flex-col gap-4">
                
                {/* Mock Video Window */}
                <div className="aspect-video bg-black rounded-2xl border border-white/5 relative overflow-hidden flex items-center justify-center">
                  
                  {/* Mock Visual Waveform Animation */}
                  <div className="absolute inset-0 flex items-center justify-center gap-1 opacity-25">
                    {[...Array(12)].map((_, i) => (
                      <div 
                        key={i}
                        className="w-1.5 bg-white rounded-full transition-all duration-300"
                        style={{ 
                          height: isPlaying ? `${Math.sin(previewStep * 1.5 + i) * 30 + 40}%` : '8%',
                          backgroundColor: i % 3 === 0 ? '#c084fc' : i % 3 === 1 ? '#22d3ee' : '#f472b6'
                        }}
                      ></div>
                    ))}
                  </div>

                  {/* Subtitle CC preview */}
                  <div className="absolute bottom-4 inset-x-6 text-center z-10 px-4 py-2.5 bg-black/85 backdrop-blur-sm border border-white/10 rounded-xl shadow-lg">
                    <p className="text-xs text-white leading-relaxed font-medium transition-all duration-300">
                      {currentPreview.sub}
                    </p>
                  </div>

                  {/* Simulated playback state */}
                  <div className="absolute top-3 left-3 bg-black/60 border border-white/10 rounded-lg px-2.5 py-1 text-[9px] uppercase tracking-wider font-extrabold flex items-center gap-1 text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse"></span>
                    <span>Lecture Playing</span>
                  </div>
                </div>

                {/* Mock Player Controls */}
                <div className="flex flex-col gap-2 bg-black/20 p-3 rounded-2xl border border-white/5">
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-mono text-gray-500">01:45</span>
                    <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-purple-500 to-cyan-500 w-[45%]"></div>
                    </div>
                    <span className="text-[10px] font-mono text-gray-500">04:34</span>
                  </div>

                  <div className="flex justify-between items-center mt-1">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-white text-black rounded-full text-xs">
                        <Pause size={10} fill="black" />
                      </div>
                      <span className="text-[10px] font-bold text-gray-400">Vol: 100%</span>
                    </div>

                    <div className="flex items-center gap-3">
                      {/* Active Track Highlight */}
                      <div className="flex items-center gap-1.5 px-2.5 py-1 bg-cyan-950/40 border border-cyan-500/30 rounded-lg text-cyan-300 font-extrabold text-[9px] uppercase shadow-[0_0_12px_rgba(6,182,212,0.15)]">
                        <Languages size={10} className="animate-spin text-cyan-300" style={{ animationDuration: '3s' }} />
                        <span>{currentPreview.dub}</span>
                      </div>

                      <div className="flex items-center gap-1.5 px-2.5 py-1 bg-white/5 border border-white/10 rounded-lg text-gray-300 font-bold text-[9px] uppercase">
                        <Subtitles size={10} />
                        <span>{currentPreview.lang}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* RAG sidebar query preview */}
                <div className="p-3 bg-purple-950/5 border border-purple-500/10 rounded-2xl flex flex-col gap-1.5">
                  <span className="text-[9px] font-black text-purple-400 uppercase tracking-widest flex items-center gap-1">
                    <Sparkles size={8} /> Grok doubt helper
                  </span>
                  
                  <div className="flex flex-col gap-1 text-left">
                    <p className="text-[10px] text-gray-300 italic">User: "AWS, Docker local-ஆ connect பண்ண முடியுமா?"</p>
                    <p className="text-[10px] text-purple-300 font-medium">Grok: "ஆமா, பண்ணலாம்! AWS CLI மூலமா Docker image-அ push பண்ண credentials வச்சி ECR-அ login பண்ணனும்..."</p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 3. Feature Showcase Section */}
          <section className="w-full max-w-7xl mx-auto px-6 py-12 border-t border-white/5 relative z-20">
            <div className="text-center mb-10">
              <span className="text-3xs font-black uppercase tracking-widest text-cyan-400">Architectural breakdown</span>
              <h3 className="text-2xl font-bold text-white mt-1">Platform Core Features</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              
              {/* Feature 1 */}
              <div className="glass-panel p-5 rounded-2xl border border-white/5 hover:border-purple-500/20 transition-all group">
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 group-hover:scale-105 transition-transform mb-4">
                  <UploadCloud size={20} />
                </div>
                <h4 className="font-extrabold text-white text-sm">Chunked ASR Extraction</h4>
                <p className="text-2xs text-gray-400 mt-2 leading-relaxed">
                  Extracts raw audio and slices it into 30s segments to bypass Whisper API limits, stitching output timestamps with microsecond precision.
                </p>
              </div>

              {/* Feature 2 */}
              <div className="glass-panel p-5 rounded-2xl border border-white/5 hover:border-cyan-500/20 transition-all group">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 group-hover:scale-105 transition-transform mb-4">
                  <Sparkles size={20} />
                </div>
                <h4 className="font-extrabold text-white text-sm">Grok Contextual RAG</h4>
                <p className="text-2xs text-gray-400 mt-2 leading-relaxed">
                  Queries local sqlite embeddings to answer doubts contextually based on transcript segments ±45s around your video watch time.
                </p>
              </div>

              {/* Feature 3 */}
              <div className="glass-panel p-5 rounded-2xl border border-white/5 hover:border-pink-500/20 transition-all group">
                <div className="w-10 h-10 rounded-xl bg-pink-500/10 border border-pink-500/20 flex items-center justify-center text-pink-400 group-hover:scale-105 transition-transform mb-4">
                  <Languages size={20} />
                </div>
                <h4 className="font-extrabold text-white text-sm">Multi-Track Remuxing</h4>
                <p className="text-2xs text-gray-400 mt-2 leading-relaxed">
                  Multiplexes visual and dubbed MP3 tracks (Tamil, Telugu, Hindi, Spanish, Hinglish, Tanglish) into a single, downloadable multi-track MP4.
                </p>
              </div>

            </div>
          </section>

          {/* 4. Stats Panel */}
          <section className="w-full max-w-7xl mx-auto px-6 py-6 border-t border-white/5 text-center relative z-20">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              <div>
                <span className="text-2xl font-black text-white bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent block">6+</span>
                <span className="text-4xs uppercase tracking-widest text-gray-500 font-bold block mt-1">Local Dialects</span>
              </div>
              <div>
                <span className="text-2xl font-black text-white bg-gradient-to-r from-pink-400 to-cyan-400 bg-clip-text text-transparent block">30s</span>
                <span className="text-4xs uppercase tracking-widest text-gray-500 font-bold block mt-1">ASR Chunk Sizes</span>
              </div>
              <div>
                <span className="text-2xl font-black text-white bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent block">100%</span>
                <span className="text-4xs uppercase tracking-widest text-gray-500 font-bold block mt-1">Dual Downloads</span>
              </div>
              <div>
                <span className="text-2xl font-black text-white bg-gradient-to-r from-purple-400 to-cyan-400 bg-clip-text text-transparent block">&lt; 0.3s</span>
                <span className="text-4xs uppercase tracking-widest text-gray-500 font-bold block mt-1">Dubs Audio Sync</span>
              </div>
            </div>
          </section>

          {/* 5. Public Footer */}
          <footer className="w-full max-w-7xl mx-auto px-6 py-4 border-t border-white/5 flex flex-col md:flex-row justify-between items-center gap-4 relative z-20 text-[10px] text-gray-500 font-bold">
            <span>&copy; 2026 Trilingo EdTech Workspace. All rights reserved.</span>
            <div className="flex gap-4">
              <span className="hover:text-gray-300 cursor-pointer">Terms of Service</span>
              <span className="hover:text-gray-300 cursor-pointer">Privacy Policy</span>
              <span className="hover:text-gray-300 cursor-pointer">Contact Support</span>
            </div>
          </footer>
        </div>
        {showAuth && renderAuthModal()}
      </>
    );
  };

  // Auth Card Modal Render Overlay
  const renderAuthModal = () => {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-6">
        
        {/* Modal Card */}
        <div className="w-full max-w-md glass-panel p-8 rounded-3xl glow-purple border border-white/10 shadow-2xl relative">
          
          {/* Close Button */}
          <button 
            onClick={() => setShowAuth(false)}
            className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors cursor-pointer text-sm font-extrabold border border-white/5 hover:border-white/10 bg-white/5 rounded-lg px-2.5 py-1"
          >
            ✕
          </button>

          <div className="text-center mb-8 flex flex-col items-center">
            <Logo onClick={() => setShowAuth(false)} />
            <p className="text-gray-400 text-[10px] mt-3 uppercase tracking-widest font-black">Multilingual AI Workspace</p>
          </div>

          <form onSubmit={handleAuth} className="space-y-5">
            {authMode === 'register' && (
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Full Name</label>
                <input 
                  type="text" 
                  required
                  placeholder="Abinayan"
                  value={authForm.name}
                  onChange={e => setAuthForm({...authForm, name: e.target.value})}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all text-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Username / Email</label>
              <input 
                type="text" 
                required
                placeholder="demo_student"
                value={authForm.email}
                onChange={e => setAuthForm({...authForm, email: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all text-xs"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Password</label>
              <input 
                type="password" 
                required
                placeholder="••••••••"
                value={authForm.password}
                onChange={e => setAuthForm({...authForm, password: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all text-xs"
              />
            </div>

            {authMode === 'register' && (
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Preferred Learning Language</label>
                <select 
                  value={authForm.preferred_language}
                  onChange={e => setAuthForm({...authForm, preferred_language: e.target.value})}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-purple-500 transition-all text-xs"
                >
                  <option value="en">English (Default)</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                  <option value="ta">Tamil (தமிழ்)</option>
                  <option value="te">Telugu (తెలుగు)</option>
                </select>
              </div>
            )}

            {authError && (
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-400 bg-rose-500/10 border border-rose-500/20 p-3 rounded-xl">
                <AlertCircle size={16} />
                <span>{authError}</span>
              </div>
            )}

            <button 
              type="submit"
              className="w-full py-3.5 bg-gradient-to-r from-purple-600 via-pink-600 to-cyan-600 hover:scale-[1.01] text-white rounded-xl font-bold shadow-lg shadow-purple-600/20 hover:shadow-purple-600/35 transition-all text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              {authMode === 'login' ? 'Access Workspace' : 'Create Account'}
            </button>
          </form>

          <div className="mt-6 text-center text-xs text-gray-400">
            {authMode === 'login' ? (
              <span>New student? <button onClick={() => setAuthMode('register')} className="text-purple-400 hover:underline font-semibold">Join Trilingo</button></span>
            ) : (
              <span>Registered member? <button onClick={() => setAuthMode('login')} className="text-purple-400 hover:underline font-semibold">Log In</button></span>
            )}
          </div>

        </div>
      </div>
    );
  };

  // ---------------------------------------------------------------------------
  // Student Dashboard
  // ---------------------------------------------------------------------------
  const renderDashboard = () => {
    return (
      <div className="flex flex-col gap-8">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-white to-gray-400 bg-clip-text text-transparent">Trilingo Workspace</h2>
            <p className="text-gray-400 mt-1">Hello {user?.name || "Student"}! Translate custom videos or study your pathways.</p>
          </div>
        </div>

        {/* Dashboard Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Custom Translation Input Widget */}
          <div className="lg:col-span-1 glass-panel p-6 rounded-3xl border border-white/5 glow-purple hover:border-purple-500/10 transition-all flex flex-col gap-5 h-fit">
            <div>
              <h3 className="text-lg font-bold flex items-center gap-2">
                <UploadCloud className="text-purple-400" />
                Custom Video Translator
              </h3>
              <p className="text-2xs text-gray-400 mt-1">Upload any custom video, choose target language, and generate audio dubs + subtitles instantly.</p>
            </div>

            <form onSubmit={handleCustomVideoUpload} className="space-y-4">
              <div>
                <label className="block text-3xs font-bold text-gray-400 uppercase tracking-widest mb-1.5">Video Title</label>
                <input 
                  type="text" 
                  required
                  placeholder="My Custom Lecture"
                  value={customUploadForm.title}
                  onChange={e => setCustomUploadForm({...customUploadForm, title: e.target.value})}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-purple-500 transition-all"
                />
              </div>

              <div>
                <label className="block text-3xs font-bold text-gray-400 uppercase tracking-widest mb-1.5">Description</label>
                <input 
                  type="text" 
                  placeholder="Optional brief description"
                  value={customUploadForm.description}
                  onChange={e => setCustomUploadForm({...customUploadForm, description: e.target.value})}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-purple-500 transition-all"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-3xs font-bold text-gray-400 uppercase tracking-widest mb-1.5">Translate to</label>
                  <select 
                    value={customUploadForm.target_lang}
                    onChange={e => setCustomUploadForm({...customUploadForm, target_lang: e.target.value})}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-purple-500 transition-all"
                  >
                    <option value="en">English</option>
                    <option value="ta">Tamil (தமிழ்)</option>
                    <option value="hi">Hindi (हिन्दी)</option>
                    <option value="te">Telugu (తెలుగు)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-3xs font-bold text-gray-400 uppercase tracking-widest mb-1.5">Source Video</label>
                  <input 
                    type="file" 
                    required
                    accept="video/*"
                    onChange={e => setCustomUploadFile(e.target.files[0])}
                    className="w-full text-3xs text-gray-400 file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-3xs file:font-bold file:bg-white/15 file:text-white cursor-pointer"
                  />
                </div>
              </div>

              <button 
                type="submit" 
                disabled={customUploading}
                className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 font-bold rounded-xl text-white shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:bg-gray-700 disabled:text-gray-500 text-xs"
              >
                {customUploading ? <RefreshCw className="animate-spin" size={14} /> : 'Process Translation'}
              </button>
            </form>
          </div>

          {/* Custom translated videos list */}
          <div className="lg:col-span-2 glass-panel p-6 rounded-3xl border border-white/5 flex flex-col gap-4 glow-cyan h-[450px]">
            <div>
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Film className="text-cyan-400" />
                My Translated Custom Videos
              </h3>
              <p className="text-2xs text-gray-400 mt-1">Select and play your custom uploaded translations with synced audio and Grok RAG.</p>
            </div>

            <div className="overflow-y-auto space-y-3 flex-1 pr-1">
              {customVideos.length === 0 ? (
                <div className="flex flex-col items-center justify-center text-center h-full text-gray-500 py-10">
                  <Film size={36} className="text-cyan-500/30 mb-2" />
                  <p className="text-xs">No custom translations generated yet.</p>
                  <p className="text-3xs text-gray-600 mt-1">Upload a video in the left panel to translate it instantly.</p>
                </div>
              ) : (
                customVideos.map(vid => {
                  const job = jobs.find(j => j.video_id === vid.id);
                  const isReady = job?.status === 'completed' || vid.subtitles.length > 0;
                  return (
                    <div 
                      key={vid.id} 
                      className="p-4 bg-black/30 rounded-2xl border border-white/5 flex justify-between items-center hover:border-cyan-500/20 transition-all"
                    >
                      <div>
                        <h4 className="text-xs font-bold text-white">{vid.title}</h4>
                        <p className="text-3xs text-gray-400 mt-1 max-w-[280px] truncate">{vid.description || "Custom translated video."}</p>
                        
                        <div className="flex gap-2 mt-2">
                          {vid.subtitles.map(s => (
                            <span key={s.id} className="text-4xs uppercase font-bold bg-white/5 border border-white/10 px-1.5 py-0.5 rounded text-cyan-400">{s.language_code}</span>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {isReady ? (
                          <>
                            <button 
                              onClick={() => {
                                setSelectedCourse({ title: "Custom Translations", instructor: user?.name, videos: [vid] });
                                setActiveVideo(vid);
                              }}
                              className="bg-white text-gray-950 px-3 py-1.5 rounded-xl text-3xs font-extrabold shadow hover:bg-gray-200 transition-all cursor-pointer flex items-center gap-1"
                            >
                              <Play size={10} fill="black" /> Play
                            </button>
                            <button 
                              onClick={() => downloadVideo(vid.id)}
                              className="bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 px-3 py-1.5 rounded-xl text-3xs font-extrabold transition-all cursor-pointer flex items-center gap-1"
                            >
                              Download Video
                            </button>
                            <button 
                              onClick={() => {
                                const subLang = vid.subtitles[0]?.language_code || 'en';
                                downloadSubtitles(vid.id, subLang);
                              }}
                              className="bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 text-cyan-300 px-3 py-1.5 rounded-xl text-3xs font-extrabold transition-all cursor-pointer flex items-center gap-1"
                            >
                              Download Subs
                            </button>
                          </>
                        ) : (
                          <div className="text-[10px] text-gray-500 flex items-center gap-1.5 bg-white/5 border border-white/5 px-3 py-1.5 rounded-xl font-bold animate-pulse">
                            <RefreshCw size={10} className="animate-spin text-purple-400" /> AI Processing...
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

        </div>
      </div>
    );
  };

  // ---------------------------------------------------------------------------
  // Courses catalog
  // ---------------------------------------------------------------------------
  const renderCourses = () => {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-white to-gray-400 bg-clip-text text-transparent">Trilingo Class pathways</h2>
          <p className="text-gray-400 mt-1">Acquire technical and career skills in English, Tamil, or Hindi.</p>
        </div>

        {courses.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-20 glass-panel border border-white/5 rounded-3xl">
            <RefreshCw className="animate-spin text-purple-500 mb-4" size={40} />
            <h3 className="text-xl font-bold">Initiating Trilingo Seeding...</h3>
            <p className="text-gray-400 mt-1 text-sm text-center">Loading paths into SQLite. Please wait 5 seconds.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {courses.map((course) => (
              <div 
                key={course.id} 
                className="glass-panel p-4 rounded-3xl border border-white/5 flex flex-col justify-between hover:border-purple-500/30 hover:-translate-y-1 transition-all duration-300"
              >
                <div>
                  <img 
                    src={course.thumbnail_url || "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=500"} 
                    alt={course.title}
                    className="w-full h-44 object-cover rounded-2xl mb-4 border border-white/5"
                  />
                  <div className="flex gap-2 mb-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-purple-500/10 text-purple-400 px-2 py-1 rounded-md">{course.category}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-cyan-500/10 text-cyan-400 px-2 py-1 rounded-md">{course.difficulty}</span>
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2 leading-tight">{course.title}</h3>
                  <p className="text-gray-400 text-sm mb-4 line-clamp-2">{course.description}</p>
                </div>
                
                <div className="flex justify-between items-center pt-2 border-t border-white/5">
                  <span className="text-xs text-gray-500">Instructor: <span className="font-semibold text-gray-300">{course.instructor}</span></span>
                  <button 
                    onClick={async () => {
                      try {
                        const res = await axios.get(`${API_BASE}/api/courses/${course.id}`);
                        setSelectedCourse(res.data);
                        if (res.data.videos && res.data.videos.length > 0) {
                          setActiveVideo(res.data.videos[0]);
                        }
                      } catch (err) {
                        alert("Could not load course details");
                      }
                    }}
                    className="flex items-center gap-1 text-xs font-bold text-purple-400 hover:text-purple-300 cursor-pointer"
                  >
                    Start Learning <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // ---------------------------------------------------------------------------
  // Admin Panel
  // ---------------------------------------------------------------------------
  const renderAdmin = () => {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Upload Form */}
        <div className="glass-panel p-6 rounded-3xl border border-white/5 h-fit flex flex-col gap-6 glow-purple">
          <div>
            <h3 className="text-xl font-bold flex items-center gap-2">
              <UploadCloud className="text-purple-400" />
              Upload Course Lesson
            </h3>
            <p className="text-xs text-gray-400 mt-1">Add lesson to seeded pathway. Auto-triggers English, Tamil, and Hindi generation.</p>
          </div>

          <form onSubmit={handleVideoUpload} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Target Course</label>
              <select 
                value={uploadForm.course_id}
                required
                onChange={e => setUploadForm({...uploadForm, course_id: e.target.value})}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-purple-500 text-sm"
              >
                <option value="">-- Select Course --</option>
                {adminCourses.map(c => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Lesson Title</label>
              <input 
                type="text" 
                required
                value={uploadForm.title}
                onChange={e => setUploadForm({...uploadForm, title: e.target.value})}
                placeholder="Introduction to AWS VPCs"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-purple-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Description / Notes</label>
              <textarea 
                rows="3"
                value={uploadForm.description}
                onChange={e => setUploadForm({...uploadForm, description: e.target.value})}
                placeholder="In this lesson we configure custom subnets."
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-purple-500 text-sm resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Lesson Index</label>
              <input 
                type="number" 
                value={uploadForm.order_index}
                onChange={e => setUploadForm({...uploadForm, order_index: parseInt(e.target.value)})}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-purple-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Select Video File</label>
              <input 
                type="file" 
                required
                accept="video/*"
                onChange={e => setUploadFile(e.target.files[0])}
                className="w-full text-xs text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-white/10 file:text-white hover:file:bg-white/20"
              />
            </div>

            <button 
              type="submit" 
              disabled={uploading}
              className="w-full py-3 bg-purple-600 hover:bg-purple-500 font-bold rounded-xl text-white shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:bg-gray-700 disabled:text-gray-500 text-sm"
            >
              {uploading ? 'Processing File...' : 'Upload & Process Dubs'}
            </button>
          </form>
        </div>

        {/* Create Course Form */}
        <div className="glass-panel p-6 rounded-3xl border border-white/5 h-fit flex flex-col gap-6">
          <div>
            <h3 className="text-xl font-bold flex items-center gap-2">
              <Compass className="text-cyan-400" />
              Create Structured Course
            </h3>
            <p className="text-xs text-gray-400 mt-1">Register a new structured EdTech pathway for students.</p>
          </div>

          <form onSubmit={handleCreateCourse} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Course Title</label>
              <input 
                type="text" 
                required
                value={newCourseForm.title}
                onChange={e => setNewCourseForm({...newCourseForm, title: e.target.value})}
                placeholder="Cloud Infrastructure & DevOps"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Category</label>
              <input 
                type="text" 
                required
                value={newCourseForm.category}
                onChange={e => setNewCourseForm({...newCourseForm, category: e.target.value})}
                placeholder="Cloud & DevOps"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Instructor Name</label>
              <input 
                type="text" 
                required
                value={newCourseForm.instructor}
                onChange={e => setNewCourseForm({...newCourseForm, instructor: e.target.value})}
                placeholder="Sarah Jenkins"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Difficulty</label>
                <select 
                  value={newCourseForm.difficulty}
                  onChange={e => setNewCourseForm({...newCourseForm, difficulty: e.target.value})}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500 text-sm"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Image Link</label>
                <input 
                  type="text" 
                  value={newCourseForm.thumbnail_url}
                  onChange={e => setNewCourseForm({...newCourseForm, thumbnail_url: e.target.value})}
                  placeholder="https://unsplash..."
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Syllabus Overview</label>
              <textarea 
                rows="3"
                required
                value={newCourseForm.description}
                onChange={e => setNewCourseForm({...newCourseForm, description: e.target.value})}
                placeholder="Master AWS configuration, docker containerization, and pipelines..."
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500 text-sm resize-none"
              />
            </div>

            <button 
              type="submit" 
              className="w-full py-3 bg-cyan-600 hover:bg-cyan-500 font-bold rounded-xl text-white shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer text-sm"
            >
              Add Course Pathway
            </button>
          </form>
        </div>

        {/* Translation Queue */}
        <div className="glass-panel p-6 rounded-3xl border border-white/5 flex flex-col gap-4 glow-cyan h-[600px] overflow-y-auto">
          <div>
            <h3 className="text-xl font-bold">Localization Queue</h3>
            <p className="text-xs text-gray-400 mt-1">Live background jobs generating dubbed tracks and VTT transcript subtitles.</p>
          </div>

          <div className="space-y-4">
            {jobs.length === 0 && <p className="text-gray-500 text-xs italic">No localization tasks running.</p>}
            
            {jobs.map(job => (
              <div key={job.id} className="p-4 bg-black/30 rounded-2xl border border-white/5 flex flex-col gap-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold truncate max-w-[120px]">{job.filename}</span>
                  <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                    job.status === 'completed' ? 'bg-emerald-500/10 text-emerald-400' :
                    job.status === 'failed' ? 'bg-rose-500/10 text-rose-400' :
                    'bg-cyan-500/10 text-cyan-400 animate-pulse'
                  }`}>
                    {job.status}
                  </span>
                </div>
                
                {/* Progress bar */}
                <div className="w-full h-1.5 bg-black/40 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-gradient-to-r from-purple-500 to-cyan-500 transition-all duration-500" 
                    style={{ width: `${job.progress}%` }}
                  ></div>
                </div>

                <div className="flex justify-between items-center text-[10px] text-gray-500 mt-1">
                  <span>Progress: {job.progress}%</span>
                  <button 
                    onClick={() => handleDeleteJob(job.id)} 
                    className="text-gray-500 hover:text-rose-400 transition-colors flex items-center gap-1 font-semibold"
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    );
  };

  const renderSettings = () => {
    return (
      <div className="glass-panel p-8 rounded-3xl border border-white/5 max-w-2xl glow-purple">
        <h3 className="text-2xl font-black mb-6 border-b border-white/10 pb-4">EdTech Preferences</h3>
        
        <div className="space-y-6">
          <div>
            <label className="block text-sm font-bold text-gray-400 mb-2">Default Study Language</label>
            <select 
              value={user?.preferred_language || 'en'} 
              onChange={async (e) => {
                const lang = e.target.value;
                setUser({...user, preferred_language: lang});
                localStorage.setItem('edtech_user', JSON.stringify({...user, preferred_language: lang}));
              }}
              className="bg-black/40 text-white border border-white/10 rounded-xl px-4 py-3 outline-none font-medium focus:border-purple-500 w-full"
            >
              <option value="en">English (Original)</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="ta">Tamil (தமிழ்)</option>
              <option value="te">Telugu (తెలుగు)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-400 mb-2">Grok AI Key configuration</label>
            <input 
              type="password"
              placeholder="sk-or-gemini-key..."
              value={geminiKey}
              onChange={e => handleSaveApiKey(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-purple-500 text-sm"
            />
            <p className="text-xs text-gray-500 mt-2">Enter your custom key to unlock state-of-the-art transcript-level doubt resolution.</p>
          </div>
        </div>
      </div>
    );
  };

  const renderContent = () => {
    if (selectedCourse) {
      return renderLearningConsole();
    }
    switch (activeTab) {
      case 'Courses': return renderCourses();
      case 'Dashboard': return renderDashboard();
      case 'Admin Panel': return renderAdmin();
      case 'Settings': return renderSettings();
      default: return renderCourses();
    }
  };

  // ---------------------------------------------------------------------------
  // LEARNING CONSOLE (Video Player + Grok RAG sidebar)
  // ---------------------------------------------------------------------------
  const renderLearningConsole = () => {
    if (!selectedCourse) return null;
    
    // Pick VTT track
    const activeSubTrack = activeVideo?.subtitles.find(s => s.language_code === selectedSubtitle);
    // Pick MP3 dubbed audio track
    const activeDubAudio = activeVideo?.audio_tracks.find(a => a.language_code === selectedAudioTrack);

    return (
      <div className="flex flex-col gap-6 min-h-[90vh]">
        
        {/* Navigation back bar */}
        <div className="flex items-center justify-between border-b border-white/5 pb-4">
          <div className="flex items-center gap-3">
            <button 
              onClick={() => {
                setSelectedCourse(null);
                setActiveVideo(null);
                fetchCourses();
              }}
              className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-bold border border-white/5 cursor-pointer transition-colors"
            >
              ← Back to Workspace
            </button>
            <h2 className="text-xl font-bold tracking-tight text-white">{selectedCourse.title}</h2>
          </div>
          <span className="text-xs text-gray-400">Instructor: <span className="font-semibold text-white">{selectedCourse.instructor}</span></span>
        </div>

        {/* Main Work Console Split */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 items-stretch">
          
          {/* Custom Video Player Column */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            
            {/* Custom Player Wrapper */}
            <div className="relative aspect-video bg-black rounded-3xl border border-white/5 overflow-hidden group shadow-2xl">
              
              {/* HTML5 Native Video Tag */}
              <video 
                ref={videoRef}
                src={activeVideo ? `${API_BASE}/files/${activeVideo.video_url}` : ""}
                crossOrigin="anonymous"
                className="w-full h-full object-contain"
                onPlay={() => syncAudioWithVideo('play')}
                onPause={() => syncAudioWithVideo('pause')}
                onTimeUpdate={handleTimeUpdate}
                onDurationChange={() => setDuration(videoRef.current ? videoRef.current.duration : 0)}
                onRateChange={() => syncAudioWithVideo('rate')}
                onSeeked={() => syncAudioWithVideo('seeked')}
                onClick={handlePlayToggle}
              >
                {/* Dynamically mount subtitle VTT tracks */}
                {activeSubTrack && (
                  <track 
                    label={selectedSubtitle} 
                    kind="subtitles" 
                    srcLang={selectedSubtitle} 
                    src={`${API_BASE}/files/${activeSubTrack.file_path}`} 
                    default 
                  />
                )}
              </video>

              {/* HTML5 Synced Dub Audio Tag */}
              {selectedAudioTrack !== 'en' && activeDubAudio && (
                <audio 
                  ref={audioRef}
                  src={`${API_BASE}/files/${activeDubAudio.file_path}`}
                  className="hidden"
                />
              )}

              {/* CC Subtitles Render Override */}
              {selectedSubtitle === 'none' && (
                <div className="absolute top-4 right-4 bg-red-500/10 border border-red-500/20 text-red-400 text-[10px] px-2 py-1 rounded-md font-bold uppercase tracking-wider">
                  CC Off
                </div>
              )}

              {/* Synced Audio Indicator */}
              {selectedAudioTrack !== 'en' && activeDubAudio && (
                <div className="absolute top-4 left-4 bg-cyan-500/15 border border-cyan-500/20 text-cyan-400 text-[10px] px-2.5 py-1 rounded-md font-black uppercase tracking-wider flex items-center gap-1.5 shadow-[0_0_15px_rgba(6,182,212,0.25)]">
                  <span className="h-1.5 w-1.5 bg-cyan-400 rounded-full animate-ping"></span>
                  Dubbed: {selectedAudioTrack.toUpperCase()} Track
                </div>
              )}

              {/* Glassmorphic Custom Control Overlay */}
              <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/90 via-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col gap-3">
                
                {/* Seek Timeline */}
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono text-gray-300">{formatTime(currentTime)}</span>
                  <input 
                    type="range"
                    min="0"
                    max={duration || 100}
                    step="0.05"
                    value={currentTime}
                    onChange={handleSeek}
                    className="flex-1 h-1.5 rounded-lg appearance-none cursor-pointer bg-white/20 accent-purple-500"
                  />
                  <span className="text-xs font-mono text-gray-300">{formatTime(duration)}</span>
                </div>

                {/* Control Action Buttons */}
                <div className="flex justify-between items-center">
                  
                  <div className="flex items-center gap-4">
                    {/* Play / Pause */}
                    <button 
                      onClick={handlePlayToggle}
                      className="p-2.5 bg-white text-black hover:bg-gray-200 rounded-full shadow-md transition-transform active:scale-95 cursor-pointer"
                    >
                      {isPlaying ? <Pause size={18} fill="black" /> : <Play size={18} fill="black" />}
                    </button>

                    {/* Mute / Volume */}
                    <div className="flex items-center gap-2">
                      <button onClick={handleMuteToggle} className="text-white hover:text-purple-400 transition-colors">
                        {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                      </button>
                      <input 
                        type="range" 
                        min="0" 
                        max="1" 
                        step="0.05" 
                        value={isMuted ? 0 : volume}
                        onChange={handleVolumeChange}
                        className="w-16 h-1 rounded-lg cursor-pointer bg-white/20 accent-purple-500"
                      />
                    </div>
                  </div>

                  {/* Right Controls */}
                  <div className="flex items-center gap-4 relative">
                    
                    {/* Subtitles CC */}
                    <div className="flex items-center gap-1">
                      <Subtitles size={16} className="text-gray-400" />
                      <select 
                        value={selectedSubtitle}
                        onChange={e => setSelectedSubtitle(e.target.value)}
                        className="bg-black/60 text-xs border border-white/10 rounded-lg px-2 py-1 text-white outline-none"
                      >
                        <option value="none">CC Off</option>
                        <option value="en">English CC</option>
                        {activeVideo?.subtitles.some(s => s.language_code === 'ta') && <option value="ta">Tamil CC</option>}
                        {activeVideo?.subtitles.some(s => s.language_code === 'hi') && <option value="hi">Hindi CC</option>}
                        {activeVideo?.subtitles.some(s => s.language_code === 'te') && <option value="te">Telugu CC</option>}
                        {activeVideo?.subtitles.some(s => s.language_code === 'hinglish') && <option value="hinglish">Hinglish CC</option>}
                        {activeVideo?.subtitles.some(s => s.language_code === 'tanglish') && <option value="tanglish">Tanglish CC</option>}
                        {activeVideo?.subtitles.some(s => s.language_code === 'es') && <option value="es">Spanish CC</option>}
                      </select>
                    </div>

                    {/* Audio Dub Select */}
                    <div className="flex items-center gap-1">
                      <Languages size={16} className="text-cyan-400 animate-pulse" />
                      <select 
                        value={selectedAudioTrack}
                        onChange={e => handleAudioTrackChange(e.target.value)}
                        className="bg-cyan-950/40 text-xs border border-cyan-500/30 rounded-lg px-2 py-1 text-cyan-300 font-bold outline-none"
                      >
                        <option value="en" className="bg-black text-white">Original Audio (EN)</option>
                        {activeVideo?.audio_tracks.some(a => a.language_code === 'ta') && <option value="ta" className="bg-black text-white">Tamil Dub (தமிழ்)</option>}
                        {activeVideo?.audio_tracks.some(a => a.language_code === 'hi') && <option value="hi" className="bg-black text-white">Hindi Dub (हिन्दी)</option>}
                        {activeVideo?.audio_tracks.some(a => a.language_code === 'te') && <option value="te" className="bg-black text-white">Telugu Dub (తెలుగు)</option>}
                        {activeVideo?.audio_tracks.some(a => a.language_code === 'hinglish') && <option value="hinglish" className="bg-black text-white">Hinglish Dub</option>}
                        {activeVideo?.audio_tracks.some(a => a.language_code === 'tanglish') && <option value="tanglish" className="bg-black text-white">Tanglish Dub</option>}
                        {activeVideo?.audio_tracks.some(a => a.language_code === 'es') && <option value="es" className="bg-black text-white">Spanish Dub (ES)</option>}
                      </select>
                    </div>

                    {/* Settings Rate */}
                    <div className="relative">
                      <button 
                        onClick={() => setShowSettingsMenu(!showSettingsMenu)} 
                        className="text-white hover:text-purple-400 transition-colors"
                      >
                        <Settings size={18} />
                      </button>
                      
                      {showSettingsMenu && (
                        <div className="absolute right-0 bottom-8 glass-panel p-2 rounded-xl border border-white/10 flex flex-col gap-1 w-24 z-20">
                          <span className="text-[9px] text-gray-500 font-bold text-center block mb-1">SPEED</span>
                          {[0.5, 0.75, 1, 1.25, 1.5, 2].map(speed => (
                            <button 
                              key={speed} 
                              onClick={() => handleSpeedChange(speed)}
                              className={`text-2xs py-1 rounded text-center hover:bg-white/10 ${playbackSpeed === speed ? 'text-purple-400 font-black' : 'text-gray-300'}`}
                            >
                              {speed}x
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                  </div>

                </div>

              </div>

            </div>

            {/* Video Meta Info */}
            <div className="glass-panel p-6 rounded-3xl border border-white/5 flex flex-col gap-4">
              <div className="flex justify-between items-start gap-4">
                <div>
                  <h3 className="text-xl font-bold">{activeVideo?.title || "Class Lesson"}</h3>
                  <p className="text-xs text-gray-500 mt-0.5">Duration: {formatTime(duration)}</p>
                </div>
                
                <div className="flex gap-2">
                  <button 
                    onClick={() => downloadVideo(activeVideo.id)}
                    className="px-3 py-1.5 bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/30 rounded-xl text-3xs font-extrabold text-purple-300 transition-all flex items-center gap-1 cursor-pointer"
                  >
                    Download Video
                  </button>
                  <button 
                    onClick={() => {
                      const subLang = selectedSubtitle === 'none' ? (activeVideo?.subtitles[0]?.language_code || 'en') : selectedSubtitle;
                      downloadSubtitles(activeVideo.id, subLang);
                    }}
                    className="px-3 py-1.5 bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/30 rounded-xl text-3xs font-extrabold text-cyan-300 transition-all flex items-center gap-1 cursor-pointer"
                  >
                    Download Subtitles
                  </button>
                </div>
              </div>
              <p className="text-sm text-gray-400 leading-relaxed">
                {activeVideo?.description || "In this course lesson we cover critical concepts and walk through setup. Toggle subtitles or switch dubbed audio tracks using player control inputs."}
              </p>
            </div>

            {/* Course Playlist */}
            {selectedCourse.videos?.length > 1 && (
              <div className="glass-panel p-6 rounded-3xl border border-white/5 flex flex-col gap-3">
                <span className="text-sm font-bold text-gray-400 uppercase tracking-widest">Course Syllabus Playlist</span>
                <div className="space-y-2 mt-1">
                  {selectedCourse.videos?.map((vid) => (
                    <div 
                      key={vid.id}
                      onClick={() => setActiveVideo(vid)}
                      className={`flex justify-between items-center p-3 rounded-2xl border transition-all cursor-pointer ${
                        activeVideo?.id === vid.id 
                          ? 'bg-purple-600/10 border-purple-500/30' 
                          : 'bg-black/20 border-transparent hover:border-white/5 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono bg-white/5 px-2.5 py-1 rounded-lg text-gray-400">{vid.order_index}</span>
                        <span className="text-sm font-bold text-white">{vid.title}</span>
                      </div>
                      <span className="text-xs text-gray-500 font-mono flex items-center gap-1">
                        <Clock size={12} /> {formatTime(vid.duration || 10)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>

          {/* GROK RAG AI TUTOR SIDEBAR PANEL */}
          <div className="lg:col-span-1 flex flex-col glass-panel rounded-3xl border border-white/5 overflow-hidden glow-purple h-[600px] lg:h-auto">
            
            {/* Grok Header */}
            <div className="p-4 border-b border-white/5 bg-purple-950/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="p-2 bg-purple-600/15 text-purple-400 rounded-xl">
                  <Sparkles size={16} />
                </span>
                <div>
                  <h4 className="font-extrabold text-sm tracking-tight text-white flex items-center gap-1">
                    Grok AI Tutor
                  </h4>
                  <span className="text-[9px] text-emerald-400 block font-bold">Temporal RAG enabled</span>
                </div>
              </div>
              
              {/* API Key settings block */}
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => setShowKeyInput(!showKeyInput)}
                  className={`p-1.5 rounded-lg border transition-colors ${geminiKey ? 'border-emerald-500/20 text-emerald-400 bg-emerald-500/5' : 'border-white/10 text-gray-400 hover:text-white'}`}
                  title="Configure Gemini API Key"
                >
                  <KeyRound size={12} />
                </button>
              </div>
            </div>

            {/* Custom API Key input panel in sidebar */}
            {showKeyInput && (
              <div className="p-3 bg-black/40 border-b border-white/5 flex flex-col gap-2">
                <label className="text-[10px] font-bold text-gray-400">GEMINI API KEY</label>
                <div className="flex gap-2">
                  <input 
                    type="password"
                    placeholder="sk-or-gemini-key..."
                    value={geminiKey}
                    onChange={e => handleSaveApiKey(e.target.value)}
                    className="flex-1 bg-black/50 border border-white/10 rounded-lg px-2.5 py-1.5 text-2xs text-white outline-none"
                  />
                  <button 
                    onClick={() => setShowKeyInput(false)}
                    className="bg-white/10 border border-white/10 hover:bg-white/15 px-2.5 rounded-lg text-2xs font-bold text-white cursor-pointer"
                  >
                    Done
                  </button>
                </div>
                <span className="text-[9px] text-gray-500">Provide your own key to power Grok's contextual explanations.</span>
              </div>
            )}

            {/* Chat Box History */}
            <div className="flex-1 p-4 overflow-y-auto space-y-4 flex flex-col justify-start">
              {doubtsHistory.length === 0 ? (
                <div className="flex flex-col items-center justify-center text-center h-full text-gray-500 p-6">
                  <HelpCircle size={32} className="text-purple-500/50 mb-3" />
                  <h5 className="font-bold text-sm text-gray-400">Clear your doubts</h5>
                  <p className="text-2xs text-gray-500 mt-1 leading-relaxed">
                    Ask Grok questions at any point. It pulls transcripts ±45s around your video timestamp for context.
                  </p>
                </div>
              ) : (
                doubtsHistory.map((doubt) => (
                  <div key={doubt.id} className="space-y-2.5">
                    {/* User Question */}
                    <div className="flex flex-col items-end">
                      <div className="bg-purple-600/15 border border-purple-500/25 p-3 rounded-2xl rounded-tr-none max-w-[85%]">
                        <p className="text-xs text-purple-200">{doubt.question}</p>
                        <button 
                          onClick={() => seekToTimestamp(doubt.timestamp)}
                          className="text-[9px] bg-purple-500/20 text-purple-300 font-bold px-2 py-0.5 rounded mt-1.5 hover:bg-purple-500/35 transition-colors cursor-pointer"
                        >
                          Ask at {formatTime(doubt.timestamp)} ⏱
                        </button>
                      </div>
                    </div>

                    {/* AI Answer */}
                    <div className="flex flex-col items-start">
                      <div className="bg-white/5 border border-white/10 p-3 rounded-2xl rounded-tl-none max-w-[90%] flex flex-col gap-1 glow-cyan">
                        <p className="text-xs text-gray-200 whitespace-pre-line leading-relaxed">{doubt.answer}</p>
                      </div>
                    </div>
                  </div>
                ))
              )}
              {tutorLoading && (
                <div className="flex gap-2 items-center text-xs text-gray-500 italic p-2">
                  <span className="h-1.5 w-1.5 bg-purple-500 rounded-full animate-ping"></span>
                  Grok is processing RAG transcript...
                </div>
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Chat Input */}
            <form onSubmit={handleAskTutor} className="p-3 border-t border-white/5 bg-black/40 flex items-center gap-2">
              <input 
                type="text" 
                value={doubtText}
                onChange={e => setDoubtText(e.target.value)}
                placeholder="Ask Grok... (captures timestamp)"
                className="flex-1 bg-black/50 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-purple-500 transition-colors"
              />
              <button 
                type="submit"
                disabled={tutorLoading || !doubtText.trim()}
                className="p-2.5 bg-purple-600 text-white rounded-xl hover:bg-purple-500 transition-colors disabled:bg-gray-800 disabled:text-gray-600 cursor-pointer"
              >
                <Send size={14} />
              </button>
            </form>

          </div>

        </div>

      </div>
    );
  };

  // ---------------------------------------------------------------------------
  // MAIN RENDER TEMPLATE
  // ---------------------------------------------------------------------------
  if (!token) {
    return renderAuth();
  }

  return (
    <div className="min-h-screen flex bg-[#030303] text-gray-100 font-sans">
      
      {/* Sidebar Navigation */}
      <aside className="w-64 border-r border-white/5 bg-black/50 flex flex-col justify-between p-6 h-screen sticky top-0">
        <div className="flex flex-col gap-8">
          {/* Logo */}
          <Logo onClick={handleLogout} />

          {/* Navigation Links */}
          <nav className="flex flex-col gap-2">
            {[
              { id: 'Courses', icon: <Compass size={18} /> },
              { id: 'Dashboard', icon: <Film size={18} /> },
              { id: 'Settings', icon: <Settings size={18} /> }
            ].map((tab) => (
              <button 
                key={tab.id}
                onClick={() => {
                  setSelectedCourse(null);
                  setActiveVideo(null);
                  setActiveTab(tab.id);
                }}
                className={`flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold border transition-all cursor-pointer ${
                  activeTab === tab.id && !selectedCourse
                    ? 'bg-purple-600/15 border-purple-500/20 text-purple-400 shadow-sm'
                    : 'text-gray-400 border-transparent hover:text-white hover:bg-white/5'
                }`}
              >
                {tab.icon}
                <span>{tab.id === 'Dashboard' ? 'Dashboard' : tab.id}</span>
              </button>
            ))}

            {/* Admin only button */}
            {user?.role === 'admin' && (
              <button 
                onClick={() => {
                  setSelectedCourse(null);
                  setActiveVideo(null);
                  setActiveTab('Admin Panel');
                  fetchJobs();
                }}
                className={`flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold border transition-all cursor-pointer mt-4 border-dashed ${
                  activeTab === 'Admin Panel' && !selectedCourse
                    ? 'bg-cyan-600/15 border-cyan-500/20 text-cyan-400'
                    : 'text-cyan-500 border-cyan-500/20 hover:text-cyan-400 hover:bg-cyan-500/5'
                }`}
              >
                <UploadCloud size={18} />
                <span>Admin Console</span>
              </button>
            )}
          </nav>
        </div>

        {/* User Profile Footer */}
        <div className="border-t border-white/5 pt-4 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span className="h-10 w-10 bg-gradient-to-tr from-purple-600 via-pink-600 to-cyan-600 text-white font-extrabold flex items-center justify-center rounded-xl text-sm shadow-md">
              {user?.name?.charAt(0).toUpperCase() || 'T'}
            </span>
            <div className="flex-1 truncate">
              <span className="text-xs font-bold text-white block truncate">{user?.name}</span>
              <span className="text-[10px] text-gray-500 block uppercase font-bold tracking-wider">{user?.role}</span>
            </div>
          </div>
          <button 
            onClick={handleLogout}
            className="w-full py-2.5 bg-white/5 hover:bg-rose-500/10 hover:text-rose-400 border border-white/5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut size={14} /> Log Out
          </button>
        </div>
      </aside>

      {/* Main Panel Area */}
      <main className="flex-1 p-8 overflow-y-auto max-w-[1300px]">
        {renderContent()}
      </main>

    </div>
  );
}

export default App;