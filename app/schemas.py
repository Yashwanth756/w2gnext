from pydantic import BaseModel, Field, ConfigDict
from typing import Literal, Optional


class Envelope(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: str = Field(min_length=1, max_length=48)
    room: str = Field(min_length=4, max_length=4, pattern=r"[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}")
    seq: int = Field(default=0, ge=0, le=2**63 - 1)
    sender: Optional[str] = Field(default=None, max_length=64)


class JoinMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["join"]
    room: str = Field(min_length=4, max_length=4, pattern=r"[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}")
    name: str = Field(min_length=1, max_length=24)
    password: str = Field(default="", max_length=128)
    invite_token: Optional[str] = Field(default=None, min_length=40, max_length=128)
    host_token: Optional[str] = Field(default=None, max_length=128)
    reconnect_token: Optional[str] = Field(default=None, max_length=128)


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
    state: Literal["play", "pause", "seek"]
    position: float = Field(default=0, ge=0, le=31536000)
    duration: float = Field(default=0, ge=0, le=31536000)


class PlaybackAppliedMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["playback_applied", "playback_sync"]
    room: str
    control_seq: int = Field(ge=1)
    playing: bool
    position: float = Field(ge=0, le=31536000)
    duration: float = Field(ge=0, le=31536000)
    wall_time: float = Field(ge=0)
