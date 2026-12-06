"""Make Georgian test utterances with Gemini TTS -> 48 kHz mono 16-bit WAV for Chrome's fake mic.
Each file: 2 s silence, the utterance, then long silence (Chrome loops the file)."""
import os
import sys
import wave

import numpy as np
from dotenv import load_dotenv
from google import genai
from google.genai import types

HERE = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(HERE, "..", ".env"))
client = genai.Client(api_key=os.environ["GOOGLE_API_KEY"], http_options={"api_version": "v1beta"})
MODEL = os.environ.get("TTS_MODEL", "gemini-3.8-flash-tts")

UTTERANCES = {
    "ka_buy": "გამარჯობა. მინდა სამსუნგის ტელეფონი Galaxy A07s, შავი ფერის. ჩამიმატე კალათაში ერთი ცალი, გთხოვ.",
    "ka_resume": "გამარჯობა, ისევ მე ვარ. რა მაქვს კალათაში და რა ღირს ახლა?",
    "ka_checkout": "კარგი, ვყიდულობ. გავაფორმოთ შეკვეთა.",
}


def tts(text: str) -> np.ndarray:
    r = client.models.generate_content(
        model=MODEL,
        contents=text,
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(voice_config=types.VoiceConfig(prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name="Kore"))),
        ),
    )
    pcm = r.candidates[0].content.parts[0].inline_data.data  # 24 kHz s16le mono
    return np.frombuffer(pcm, dtype=np.int16)


def write(name: str, pcm24: np.ndarray, tail_s: float) -> None:
    x = np.repeat(pcm24, 2)  # 24k -> 48k (simple, fine for ASR)
    sil = lambda s: np.zeros(int(48000 * s), np.int16)
    out = np.concatenate([sil(2), x, sil(tail_s)])
    with wave.open(os.path.join(HERE, name + ".wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000); w.writeframes(out.tobytes())
    print(name, f"{len(x) / 48000:.1f}s speech")


if __name__ == "__main__":
    for k in sys.argv[1:] or UTTERANCES:
        write(k, tts(UTTERANCES[k]), 90)
