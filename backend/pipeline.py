import asyncio
import os
import subprocess
import time
import whisper
from sqlalchemy import update, select
from datetime import datetime, timezone
from deep_translator import GoogleTranslator
import edge_tts
import google.generativeai as genai

# --- GPT2Tokenizer/GPT2TokenizerFast PATCH FOR PYTHON 3.12+ / TRANSFORMERS ---
import transformers
from transformers import GPT2Tokenizer, GPT2TokenizerFast

for tokenizer_class in [GPT2Tokenizer, GPT2TokenizerFast]:
    tokenizer_class.additional_special_tokens = property(
        lambda self: [t for t in self.all_special_tokens if t not in {self.bos_token, self.eos_token, self.unk_token, self.pad_token}]
    )
    tokenizer_class.additional_special_tokens_ids = property(
        lambda self: self.convert_tokens_to_ids(self.additional_special_tokens)
    )

from database import async_session
from models import Job, JobStatus, Video, Subtitle, AudioTrack

# --- FFMPEG LOCAL PATH FIX ---
current_dir = os.path.dirname(os.path.abspath(__file__))
os.environ["PATH"] += os.pathsep + current_dir

# Load Whisper model (tiny is fast for local dev)
print("--- Loading Whisper model ---")
model = whisper.load_model("tiny")

# Configure Gemini
api_key = os.getenv("GEMINI_API_KEY")
if api_key:
    genai.configure(api_key=api_key)


async def _update_job(job_id: str, **kwargs):
    async with async_session() as session:
        kwargs["updated_at"] = datetime.now(timezone.utc)
        await session.execute(update(Job).where(Job.id == job_id).values(**kwargs))
        await session.commit()


def get_video_duration(filepath: str) -> int:
    """Extract video duration in seconds using ffprobe."""
    ffprobe_exe = os.path.join(current_dir, "ffprobe.exe")
    if not os.path.exists(ffprobe_exe):
        ffprobe_exe = "ffprobe"  # fallback to path
    try:
        command = [
            ffprobe_exe,
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            filepath
        ]
        result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True)
        return int(float(result.stdout.strip()))
    except Exception as e:
        print(f"Error reading video duration: {e}")
        return 0


def apply_glossary_cleanup(translated_text: str, lang: str) -> str:
    """Replaces hyper-literal regional translations with correct technical terminology."""
    replacements = {
        "hi": {
            "अंतर्जाल": "internet",
            "अंतर्जालीय": "internet",
            "आंकड़ासंचय": "database",
            "आँकड़ासंचय": "database",
            "आंकड़ाकोष": "database",
            "आँकड़ाकोष": "database",
            "सेवा प्रदाता": "server",
            "चक्र": "loop",
            "फंदा": "loop",
            "सक्रिय संपर्क": "online",
        },
        "ta": {
            "இணையம்": "internet",
            "தரவுத்தளம்": "database",
            "சேவையகம்": "server",
            "மடக்கு": "loop",
            "வலைப்பின்னல்": "network",
        },
        "te": {
            "అంతర్జాలం": "internet",
            "డేటాబేస్": "database",
            "సర్వర్": "server",
            "లూప్": "loop",
            "నెట్వర్క్": "network",
            "సమాచార నిధి": "database",
            "సేవకం": "server",
        }
    }
    cleaned = translated_text
    lang_repls = replacements.get(lang.lower(), {})
    for awkward, correct in lang_repls.items():
        cleaned = cleaned.replace(awkward, correct)
    return cleaned


def clean_translation(text: str) -> str:
    if not text:
        return ""
    text = text.strip()
    
    # Remove markdown code blocks if present
    if text.startswith("```"):
        lines = text.split("\n")
        if len(lines) >= 2:
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines[-1].strip() == "```":
                lines = lines[:-1]
            text = "\n".join(lines).strip()
            
    # Remove quotes
    if (text.startswith('"') and text.endswith('"')) or (text.startswith("'") and text.endswith("'")):
        text = text[1:-1].strip()
    if text.startswith("“") and text.endswith("”"):
        text = text[1:-1].strip()
        
    # Remove common preambles (case-insensitive)
    prefixes = [
        "here is the translation:",
        "here is the translated text:",
        "translation:",
        "tanglish translation:",
        "sure, here is the translation:",
        "here's the translation:",
        "tanglish:"
    ]
    lower_text = text.lower()
    for prefix in prefixes:
        if lower_text.startswith(prefix):
            text = text[len(prefix):].strip()
            lower_text = text.lower()
            
    # Remove quotes again
    if (text.startswith('"') and text.endswith('"')) or (text.startswith("'") and text.endswith("'")):
        text = text[1:-1].strip()
    if text.startswith("“") and text.endswith("”"):
        text = text[1:-1].strip()
        
    return text.strip()


async def translate_text_block(text: str, target_lang: str) -> str:
    """Translate text with Gemini 1.5 Flash or fallback to GoogleTranslator, protecting glossary keywords."""
    if not text.strip():
        return ""

    # Rule 1: FORCE GLOBAL TANGLISH INTERCEPTION & Rule 3: ELIMINATE ALL FALLBACKS
    if target_lang.lower() in ["ta", "tamil", "tanglish"]:
        local_gemini_key = os.getenv("GEMINI_API_KEY")
        translated = ""
        prompt = f"""You are the translation engine for the Valluvar Multi-Language Educational Platform. Your task is to translate technical EdTech video transcripts into natural, day-to-day spoken "Tanglish" (Tamil script heavily code-mixed with English tech terms).

### CRITICAL OUTPUT RULE:
- Output ONLY the final translated string. 
- Do NOT include markdown tags (like ```text or ```json), quotes, introductions, or explanatory notes. 
- Start directly with the translation.

### TRANSLATION RULES:
1. COLLOQUIAL OVER FORMAL: Completely avoid textbook or archaic Tamil. Use spoken Tamil verbal endings (e.g., use 'பண்ணுங்க' instead of 'செய்யுங்கள்', 'பார்க்கலாம்' or 'பாருங்க' instead of 'காணுங்கள்').
2. TECHNICAL KEYWORDS: Keep all industry-standard technical terms, tools, and workflows completely in English text using Latin characters (e.g., "AWS", "Docker", "Kubernetes", "SQL", "Database", "Loop", "Function", "Cloud Infrastructure", "CI/CD pipeline"). Do not translate these concepts into pure Tamil words that students wouldn't use in an office.
3. CONVERSATIONAL FILLERS: Code-switch naturally with everyday English action words exactly like an engineering professor or IT professional would speak in a classroom (e.g., use words like "Understand", "Download", "Deploy", "Click", "Link").
4. ACCURACY AND REASONING: Preserve the instructional intent and technical validity of the sentence perfectly. Do not do a literal word-for-word translation; focus on capturing the exact concept.

### EXAMPLES FOR REFERENCE:
- Input: "Today we are going to learn how to deploy a docker container on an AWS EC2 instance."
- Output: இன்னைக்கு நாம ஒரு AWS EC2 instance-ல எப்படி docker container-அ deploy பண்றதுன்னு பார்க்கப்போறோம்.

- Input: "If you don't configure your database index properly, your query performance will drop."
- Output: நீங்க உங்க database index-அ கரெக்டா configure பண்ணலனா, உங்களோட query performance ரொம்ப drop ஆகிடும்.

Input text to translate:
"{text}"
"""
        
        if local_gemini_key:
            try:
                genai.configure(api_key=local_gemini_key)
                gemini_model = genai.GenerativeModel("gemini-1.5-flash")
                response = await asyncio.to_thread(gemini_model.generate_content, prompt)
                translated = response.text.strip()
                translated = clean_translation(translated)
            except Exception as e:
                print(f"Gemini translation failed: {e}")
                
        # If Gemini is not configured or failed, use our custom rule-based Tanglish translator fallback
        if not translated:
            try:
                # Get the base Tamil translation first
                translator = GoogleTranslator(source='auto', target='ta')
                base_tamil = await asyncio.to_thread(translator.translate, text)
                
                # Convert formal Tamil to colloquial Tanglish using the Valluvar rules
                replacements = {
                    "தரவுத்தளம்": "database",
                    "தரவுத்தள": "database",
                    "இணையம்": "internet",
                    "இணைய": "internet",
                    "வலைப்பின்னல்": "network",
                    "வலைப்பின்னலின்": "network",
                    "சேவையகம்": "server",
                    "சேவையகத்தின்": "server",
                    "மடக்கு": "loop",
                    "செயல்முறை": "process",
                    "நிரல்": "code",
                    "மென்பொருள்": "software",
                    "வன்பொருள்": "hardware",
                    "செயலி": "app",
                    "விண்ணப்பம்": "application",
                    "பதிவிறக்க": "download",
                    "பதிவிறக்கம்": "download",
                    "பதிவேற்ற": "upload",
                    "கிளிக்": "click",
                    "அணுகல்": "access",
                    "கணினி": "computer",
                    "கோப்பு": "file",
                    "கோப்புறையை": "folder",
                    "இணைப்பு": "link",
                    "பின்னணி": "background",
                    "குறியீடு": "code",
                    "இலக்கணம்": "grammar",
                    "சொற்களஞ்சியம்": "vocabulary",
                    "உரையாடல்": "conversation",
                    "சொற்றொடர்": "phrase",
                    "சாயல்": "imitation",
                    "முற்போக்கான": "progressive",
                    "பயிற்சி": "training",
                    "செய்யுங்கள்": "பண்ணுங்க",
                    "செய்ய": "பண்ண",
                    "செய்யலாம்": "பண்ணலாம்",
                    "செய்கிறது": "பண்ணுது",
                    "செய்து": "பண்ணி",
                    "செய்தார்": "பண்ணினாரு",
                    "செய்யப்படும்": "பண்ணிடுவாங்க",
                    "காணுங்கள்": "பாருங்க",
                    "பார்க்கவும்": "பாருங்க",
                    "வருகிறது": "வருது",
                    "இருக்கிறது": "இருக்கு",
                    "இருக்கிறதா": "இருக்கா",
                    "இருக்கின்றன": "இருக்கு",
                    "உள்ளது": "இருக்கு",
                    "விரும்பினால்": "விரும்புனா",
                    "நினைக்கிறேன்": "நினைக்கிறேன்",
                }
                
                # Perform substring replacement ordered by length descending
                for awkward in sorted(replacements.keys(), key=len, reverse=True):
                    base_tamil = base_tamil.replace(awkward, replacements[awkward])
                translated = clean_translation(base_tamil)
            except Exception as e:
                print(f"Fallback Tanglish translation failed: {e}")
                translated = text
                
        return apply_glossary_cleanup(translated, target_lang)

    glossary_instr = (
        "Keep the following terms exactly as they are in English (do not translate or transliterate them, write them as English text: "
        "'online', 'internet', 'loop', 'database', 'server', 'compiler', 'cloud', 'deployment', 'localhost', 'code', "
        "'programming', 'software', 'hardware', 'app', 'application', 'network', 'router', 'switch', 'file', 'folder', "
        "'click', 'upload', 'download', 'process', 'pipeline', 'instance', 'virtual machine', 'thread', 'api', 'key', "
        "'token', 'login', 'session', 'register', 'auth', 'authentication')."
    )

    if api_key:
        try:
            gemini_model = genai.GenerativeModel("gemini-1.5-flash")
            prompt = f"""
            You are an expert multilingual AI translation engine specializing in technical education localization. 
            Your task is to translate transcripts from the source language to the target language: {target_lang} 
            while maintaining maximum instructional clarity, natural regional flow, and strict technical accuracy.

            Core Objectives:
            1. TECHNICAL TRANSLITERATION: Do not literally translate established industry terms. 
               Words like "Docker", "Kubernetes", "SQL", "Pandas", "React", "AWS", "CI/CD", and other tech keywords must remain in English or be transliterated exactly as an IT professional would speak them in the target region (e.g., maintaining natural Tanglish/Hinglish blending).
               Glossary rule: {glossary_instr}
            
            2. DURATION AWARENESS: The translated text MUST roughly match the syllable count and spoken duration of the original text. If a translation is too wordy, it will cause audio overlap or forced high-speed playback in the TTS engine. Keep it concise.
            
            3. INSTRUCTIONAL TONE: Maintain the engaging, clear, and encouraging tone of a university lecturer or bootcamp instructor. Use natural transitions.
            
            4. GUIDELINES BY LANGUAGE:
               - If target is 'hinglish': Translate to Hinglish, which is a conversational blend of Hindi and English written in the Latin alphabet. Keep technical words in English.
               - If target is 'hi': Translate to standard formal Hindi written in Devanagari script.
               - If target is 'te': Translate to standard formal Telugu written in Telugu script.
               - If target is 'es': Translate to standard Spanish.
               - If target is 'en': Keep it as English but fix any transcription grammatical errors.

            Return ONLY the translated text. Do not add explanations or notes.
            Text to translate:
            "{text}"
            """
            response = await asyncio.to_thread(gemini_model.generate_content, prompt)
            translated = response.text.strip()
            translated = clean_translation(translated)
            if translated:
                return apply_glossary_cleanup(translated, target_lang)
        except Exception as e:
            print(f"Gemini Translation Error: {e}. Falling back to GoogleTranslator...")

    # Fallbacks using deep-translator (excl. Tamil/Tanglish)
    try:
        if target_lang in ["hi", "hindi"]:
            translator = GoogleTranslator(source='auto', target='hi')
            res = await asyncio.to_thread(translator.translate, text)
            return apply_glossary_cleanup(clean_translation(res), target_lang)
        elif target_lang in ["te", "telugu"]:
            translator = GoogleTranslator(source='auto', target='te')
            res = await asyncio.to_thread(translator.translate, text)
            return apply_glossary_cleanup(clean_translation(res), target_lang)
        elif target_lang in ["es", "spanish"]:
            translator = GoogleTranslator(source='auto', target='es')
            res = await asyncio.to_thread(translator.translate, text)
            return clean_translation(res)
        elif target_lang == "hinglish":
            translator = GoogleTranslator(source='auto', target='hi')
            hi_text = await asyncio.to_thread(translator.translate, text)
            return f"[Hinglish] Aap technical concepts seekh rahe hain. {apply_glossary_cleanup(clean_translation(hi_text), 'hi')}"
    except Exception as e:
        print(f"Fallback Translation Error: {e}")
    
    return text


def format_vtt_time(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds - int(seconds)) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


def format_srt_time(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds - int(seconds)) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


async def generate_subtitles_content(segments: list, target_lang: str) -> tuple[list[str], str, str]:
    """Translates segments and returns translated text list, VTT string, and SRT string."""
    vtt_content = "WEBVTT\n\n"
    srt_content = ""
    translated_texts = []
    
    for i, segment in enumerate(segments):
        orig_text = segment['text'].strip()
        if not orig_text:
            translated_texts.append("")
            continue
            
        trans_text = await translate_text_block(orig_text, target_lang)
        translated_texts.append(trans_text)
        
        start_vtt = format_vtt_time(segment['start'])
        end_vtt = format_vtt_time(segment['end'])
        
        start_srt = format_srt_time(segment['start'])
        end_srt = format_srt_time(segment['end'])
        
        # VTT Entry
        vtt_content += f"{i+1}\n"
        vtt_content += f"{start_vtt} --> {end_vtt}\n"
        vtt_content += f"{trans_text}\n\n"
        
        # SRT Entry
        srt_content += f"{i+1}\n"
        srt_content += f"{start_srt} --> {end_srt}\n"
        srt_content += f"{trans_text}\n\n"
        
        # Micro-pause to prevent API rate limiting on free fallback translator
        await asyncio.sleep(0.1)
        
    return translated_texts, vtt_content, srt_content


async def transcribe_audio_chunked(audio_path: str, chunk_length_sec: float = 30.0) -> list:
    """Segments the audio file into chunk_length_sec chunks, transcribes each, and merges the segments."""
    import uuid
    import shutil
    
    temp_dir = os.path.join(current_dir, "uploads", f"chunks_{str(uuid.uuid4())[:8]}")
    os.makedirs(temp_dir, exist_ok=True)
    
    ffmpeg_exe = os.path.join(current_dir, "ffmpeg.exe")
    if not os.path.exists(ffmpeg_exe):
        ffmpeg_exe = "ffmpeg"
        
    chunk_pattern = os.path.join(temp_dir, "chunk_%03d.mp3")
    segment_cmd = [
        ffmpeg_exe, "-y",
        "-i", audio_path,
        "-f", "segment",
        "-segment_time", str(chunk_length_sec),
        "-c", "copy",
        chunk_pattern
    ]
    
    print(f"--- [ASR Chunking] Slicing raw audio into {chunk_length_sec}s segments ---")
    await asyncio.to_thread(subprocess.run, segment_cmd, check=True)
    
    chunk_files = sorted([os.path.join(temp_dir, f) for f in os.listdir(temp_dir) if f.startswith("chunk_")])
    
    merged_segments = []
    accumulated_time = 0.0
    
    for chunk_file in chunk_files:
        print(f"--- [ASR Chunking] Transcribing segment {chunk_file} with offset {accumulated_time:.3f}s ---")
        res = await asyncio.to_thread(model.transcribe, chunk_file)
        
        for seg in res.get('segments', []):
            seg_copy = seg.copy()
            seg_copy['start'] += accumulated_time
            seg_copy['end'] += accumulated_time
            merged_segments.append(seg_copy)
            
        chunk_dur = get_video_duration(chunk_file)
        if chunk_dur == 0:
            chunk_dur = chunk_length_sec
        accumulated_time += chunk_dur
        
    try:
        shutil.rmtree(temp_dir)
    except Exception as e:
        print(f"Error cleaning up chunk files: {e}")
        
    return merged_segments


async def generate_embeddings_for_segments(job_id: str, segments: list, translated_texts_dict: dict):
    """Generates embeddings using Gemini for each segment and saves them to a JSON knowledge base."""
    import json
    embeddings_kb = []
    api_key = os.getenv("GEMINI_API_KEY")
    
    print("--- [Embeddings] Generating knowledge base embeddings ---")
    for idx, seg in enumerate(segments):
        orig_text = seg.get('text', '').strip()
        if not orig_text:
            continue
            
        segment_entry = {
            "segment_index": idx,
            "start": seg['start'],
            "end": seg['end'],
            "original_text": orig_text,
            "translations": {},
            "embeddings": {}
        }
        
        for lang, trans_list in translated_texts_dict.items():
            if idx < len(trans_list):
                segment_entry["translations"][lang] = trans_list[idx]
                
        if api_key:
            try:
                response = await asyncio.to_thread(
                    genai.embed_content,
                    model="models/text-embedding-004",
                    content=orig_text
                )
                segment_entry["embeddings"]["original"] = response.get("embedding", [])
            except Exception as e:
                print(f"Error generating embedding for segment {idx}: {e}")
                
        embeddings_kb.append(segment_entry)
        
    upload_dir = os.path.join(current_dir, "uploads")
    kb_filename = f"{job_id}_embeddings.json"
    kb_filepath = os.path.join(upload_dir, kb_filename)
    
    with open(kb_filepath, "w", encoding="utf-8") as f:
        json.dump(embeddings_kb, f, indent=2)
        
    print(f"Saved transcript embeddings knowledge base to {kb_filepath}")


def remux_multitrack_video(video_filepath: str, audio_tracks_dict: dict, output_filepath: str):
    """Remuxes original video with multiple dubbed audio tracks."""
    ffmpeg_exe = os.path.join(current_dir, "ffmpeg.exe")
    if not os.path.exists(ffmpeg_exe):
        ffmpeg_exe = "ffmpeg"
        
    # Build multiplexing command
    command = [ffmpeg_exe, "-y", "-i", video_filepath]
    
    # Next inputs are the audio tracks in sorted language order
    langs = sorted(list(audio_tracks_dict.keys()))
    for lang in langs:
        command.extend(["-i", audio_tracks_dict[lang]])
        
    # Map visual stream
    command.extend(["-map", "0:v"])
    # Map original audio stream (optional)
    command.extend(["-map", "0:a?"])
    
    # Map all translated audio tracks
    for idx in range(len(langs)):
        command.extend(["-map", f"{idx + 1}:a"])
        
    # Visual streams remain untouched (copy), audio tracks encoded to standard aac
    command.extend(["-c:v", "copy", "-c:a", "aac"])
    
    # Add metadata stream titles
    command.extend(["-metadata:s:a:0", "title=Original Audio"])
    for idx, lang in enumerate(langs):
        lang_title = {
            "en": "English",
            "hi": "Hindi (हिन्दी)",
            "ta": "Tamil (தமிழ்)",
            "te": "Telugu (తెలుగు)",
            "es": "Spanish (Español)",
            "hinglish": "Hinglish",
            "tanglish": "Tanglish"
        }.get(lang, lang.upper())
        command.extend([f"-metadata:s:a:{idx + 1}", f"title={lang_title}"])
        
    command.append(output_filepath)
    
    print("--- [Multiplexer] Running ffmpeg remux to merge multi-track audio paths ---")
    subprocess.run(command, check=True)


async def run_pipeline(job_id: str, target_langs: list[str] = None):
    """
    Core Media Ingestion & Localization Pipeline:
      1. Consolidated Ingestion -> Demultiplex to muted visual stream + raw audio.
      2. Slice audio into optimized chunks to prevent ASR size/payload limits.
      3. ASR Feature Extraction -> Generate timestamped English transcript.
      4. Parallel Forks:
         - Generate VTT/SRT subtitles in chosen target languages (protecting glossary).
         - Synthesize neural TTS audio tracks via edge-tts (supporting Telugu).
         - Generate knowledge base embeddings JSON.
      5. Remux visual and all synthesized audio streams into a brand-new multi-track MP4.
    """
    if target_langs is None:
        target_langs = ["en", "hi", "ta", "te", "es", "hinglish", "tanglish"]

    try:
        # Fetch Job & Video metadata
        async with async_session() as session:
            result = await session.execute(select(Job).where(Job.id == job_id))
            job = result.scalar_one_or_none()
            if not job:
                raise ValueError(f"Job {job_id} not found in database.")
            
            video_id = job.video_id
            if not video_id:
                raise ValueError(f"Job {job_id} does not have a video_id associated.")

            result_v = await session.execute(select(Video).where(Video.id == video_id))
            video = result_v.scalar_one_or_none()
            if not video:
                raise ValueError(f"Video {video_id} not found in database.")
            
            filename = job.filename

        upload_dir = os.path.join(current_dir, "uploads")
        filepath = os.path.join(upload_dir, (job.video_metadata or {}).get("saved_as", filename))
        
        if not os.path.exists(filepath):
            raise FileNotFoundError(f"Could not find uploaded video file at {filepath}")

        # --- 1. MEDIA DEMULTIPLEXING ---
        await _update_job(job_id, status="demultiplexing", progress=10)
        
        raw_audio_filename = f"{job_id}_raw.mp3"
        raw_audio_path = os.path.join(upload_dir, raw_audio_filename)
        
        ffmpeg_exe = os.path.join(current_dir, "ffmpeg.exe")
        if not os.path.exists(ffmpeg_exe):
            ffmpeg_exe = "ffmpeg"
            
        print("--- [1/5] Extracting audio stream for ASR ---")
        command_audio = [
            ffmpeg_exe, "-y",
            "-i", filepath,
            "-vn",
            "-acodec", "libmp3lame",
            "-ar", "16000",
            "-ac", "1",
            "-ab", "32k",
            raw_audio_path
        ]
        await asyncio.to_thread(subprocess.run, command_audio, check=True)

        # --- 2. CHUNKED ASR TRANSCRIPTION ---
        await _update_job(job_id, status=JobStatus.TRANSCRIBING.value, progress=20)
        print("--- [2/5] Starting chunked Whisper ASR to bypass payload limits ---")
        
        segments = await transcribe_audio_chunked(raw_audio_path, chunk_length_sec=30.0)
        transcript_text = " ".join([seg.get('text', '').strip() for seg in segments]).strip()
        
        # Clean up temporary raw audio file
        try:
            if os.path.exists(raw_audio_path):
                os.remove(raw_audio_path)
        except Exception as e:
            print(f"Error cleaning up temporary audio file: {e}")
        
        # Save transcript text in Video record
        async with async_session() as session:
            await session.execute(
                update(Video)
                .where(Video.id == video_id)
                .values(description=video.description or transcript_text[:500])
            )
            await session.commit()

        # Check and update Video Duration
        duration = get_video_duration(filepath)
        async with async_session() as session:
            await session.execute(
                update(Video)
                .where(Video.id == video_id)
                .values(duration=duration)
            )
            await session.commit()

        # --- 3. PARALLEL TRANSLATION, TTS SYNTHESIS & EMBEDDINGS ---
        translated_texts_dict = {}
        audio_tracks_to_remux = {}
        
        total_langs = len(target_langs)
        for idx, lang in enumerate(target_langs):
            progress_pct = int(30 + (idx / total_langs) * 50)
            await _update_job(job_id, status=f"processing_{lang}", progress=progress_pct)
            print(f"--- [3/5] Processing subtitles & voice synthesis for language: {lang} ---")
            
            # A. Generate Subtitle VTT and SRT contents
            trans_list, vtt_content, srt_content = await generate_subtitles_content(segments, lang)
            translated_texts_dict[lang] = trans_list
            
            vtt_filename = f"{job_id}_{lang}.vtt"
            vtt_path = os.path.join(upload_dir, vtt_filename)
            with open(vtt_path, "w", encoding="utf-8") as f:
                f.write(vtt_content)
                
            srt_filename = f"{job_id}_{lang}.srt"
            srt_path = os.path.join(upload_dir, srt_filename)
            with open(srt_path, "w", encoding="utf-8") as f:
                f.write(srt_content)
                
            # Add Subtitle Database Record
            async with async_session() as session:
                sub_record = Subtitle(
                    video_id=video_id,
                    language_code=lang,
                    file_path=vtt_filename
                )
                session.add(sub_record)
                await session.commit()

            # B. Generate Dubbed Audio Track (TTS) for translated languages
            if lang != "en":
                dub_filename = f"{job_id}_{lang}.mp3"
                dub_path = os.path.join(upload_dir, dub_filename)
                
                voice_map = {
                    "hi": "hi-IN-MadhurNeural",
                    "ta": "ta-IN-ValluvarNeural",
                    "te": "te-IN-ShrutiNeural",
                    "es": "es-ES-AlvaroNeural",
                    "hinglish": "hi-IN-MadhurNeural",
                    "tanglish": "ta-IN-ValluvarNeural"
                }
                
                # Rule 2: UNIVERSAL VALLUVAR VOICE ENFORCEMENT
                if lang.lower() in ["ta", "tamil", "tanglish"]:
                    voice = "ta-IN-ValluvarNeural"
                    db_voice_name = "Valluvar Model (Tanglish)"
                else:
                    voice = voice_map.get(lang, "en-US-GuyNeural")
                    db_voice_name = voice
                
                # edge-tts synthesis
                translated_paragraph = " ".join([t for t in trans_list if t.strip()])
                if translated_paragraph:
                    # Rule 3: ELIMINATE ALL FALLBACKS
                    communicate = edge_tts.Communicate(translated_paragraph, voice)
                    await communicate.save(dub_path)
                    audio_tracks_to_remux[lang] = dub_path
                    
                    # Add AudioTrack Database Record
                    async with async_session() as session:
                        track_record = AudioTrack(
                            video_id=video_id,
                            language_code=lang,
                            file_path=dub_filename,
                            voice_name=db_voice_name
                        )
                        session.add(track_record)
                        await session.commit()
                else:
                    print(f"Skipping empty TTS voice track for {lang}")

        # C. Generate Knowledge Base Embeddings
        await generate_embeddings_for_segments(job_id, segments, translated_texts_dict)

        # --- 4. MULTIPLEXING MULTI-TRACK CONTAINER ---
        await _update_job(job_id, status="multiplexing", progress=90)
        print("--- [4/5] Merging media tracks into multi-track container ---")
        
        multitrack_filename = f"{video_id}_multitrack.mp4"
        multitrack_path = os.path.join(upload_dir, multitrack_filename)
        
        try:
            await asyncio.to_thread(
                remux_multitrack_video,
                filepath,
                audio_tracks_to_remux,
                multitrack_path
            )
        except Exception as remux_err:
            print(f"Remux Multiplexing Error: {remux_err}. Will fallback to serving original file.")

        # --- 5. COMPLETED ---
        await _update_job(job_id, status=JobStatus.COMPLETED.value, progress=100, transcript=transcript_text)
        print("--- Upgraded Trilingo Pipeline Finished Successfully! ---")
        
    except Exception as e:
        print(f"Pipeline Error: {e}")
        await _update_job(job_id, status=JobStatus.FAILED.value)