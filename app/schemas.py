from pydantic import BaseModel, Field, ConfigDict
from typing import Literal, Optional


class Envelope(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: str = Field(min_length=1, max_length=48)
    room: str = Field(min_length=8, max_length=8, pattern=r"[A-Z2-9]{8}")
    seq: int = Field(default=0, ge=0, le=2**63 - 1)
    sender: Optional[str] = Field(default=None, max_length=64)


class JoinMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["join"]
    room: str
    name: str = Field(min_length=1, max_length=24)
    password: str = Field(default="", max_length=128)


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["chat"]
    room: str
    seq: int = Field(ge=0)
    text: str = Field(min_length=1, max_length=500)


class PlaybackMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["playback"]
    room: str
    seq: int = Field(ge=0)
    state: Literal["play", "pause", "seek", "change", "stop"]
    position: float = Field(default=0, ge=0, le=31536000)
    wall_time: float = Field(default=0, ge=0)
    request_control: bool = False
    media_id: Optional[str] = Field(default=None, max_length=64)
