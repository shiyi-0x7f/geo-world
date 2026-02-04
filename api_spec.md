# API Specification & Data Models

## 1. Overview
This document defines the contract between the Frontend (Next.js) and Backend (FastAPI). It specifies the data models for AI interaction, the Server-Sent Events (SSE) protocol, and the expected data structures.

## 2. Core Constraints
-   **Coordinate System**: Standard Cartesian, Origin $(0,0)$ at center. Visible range approx $x \in [-10, 10], y \in [-10, 10]$.
-   **Command Syntax**: Strictly valid GeoGebra English commands (e.g., `Point(1, 2)` not `Point(1; 2)`).

## 3. Data Models

### 3.1 Backend (Python / Pydantic)
These models define the structure expected from the AI and used internally.

```python
from pydantic import BaseModel, Field
from typing import List, Optional, Literal

class Coordinate(BaseModel):
    x: float
    y: float
    label: Optional[str] = None  # e.g., "A"

class GeoGebraCommand(BaseModel):
    command: str = Field(..., description="Valid GeoGebra command script")
    label: Optional[str] = Field(None, description="Label for the object created, e.g., 'A'")
    description: Optional[str] = Field(None, description="Explanation for what this command draws")

class GeometricShape(BaseModel):
    type: Literal["Triangle", "Circle", "Square", "Line", "Point", "Other"]
    vertices: List[str] = [] # List of labels, e.g., ["A", "B", "C"]
    properties: List[str] = [] # e.g., ["Isosceles", "Right-Angled"]

class AIAnalysisResult(BaseModel):
    """Structured output expected from the LLM"""
    summary: str = Field(..., description="Semantic summary of the image")
    shapes: List[GeometricShape] = Field(default_factory=list)
    coordinate_setup: str = Field(..., description="Explanation of coordinate system assumptions")
    commands: List[GeoGebraCommand] = Field(..., description="Ordered list of commands to reconstruct the image")
```

### 3.2 Frontend (TypeScript)
Interfaces for type safety in the React application.

```typescript
// Core types
export interface GGBCommand {
  command: string;      // The actual script, e.g., "A = (0, 0)"
  label?: string;       // "A"
  description?: string; // "Top vertex of the triangle"
}

export interface AnalysisState {
  status: 'idle' | 'uploading' | 'analyzing' | 'complete' | 'error';
  logs: string[];       // "Thinking...", "Detected Triangle..."
  commands: GGBCommand[];
  error?: string;
}

// SSE Event Payload Types
export type SSEEvent = 
  | { type: 'status'; message: string }
  | { type: 'thought'; content: string }
  | { type: 'command'; data: GGBCommand }
  | { type: 'error'; message: string }
  | { type: 'done'; summary: string };
```

## 4. API Endpoints

### 4.1 Analyze Image (Streamed)
**URL**: `POST /api/v1/analyze`
**Content-Type**: `multipart/form-data`

**Request Parameters:**
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `file` | `File` | Yes | Image file (Top 5MB, format: jpg, png, webp) |
| `mode` | `String` | No | `standard` (default) or `step-by-step` |

**Response**: `text/event-stream` (Server-Sent Events)

**Stream Protocol:**
The server sends a sequence of named events.

**Sequence Diagram:**
```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant Backend
    participant AI

    User->>Frontend: Upload Image
    Frontend->>Backend: POST /analyze (Multipart)
    Backend->>AI: Send Image + Prompt
    
    loop Stream Chunks
        AI-->>Backend: Chunk (Thinking/Token)
        Backend-->>Frontend: Event: "thought" (data: "Identifying shapes...")
    end

    loop Command Generation
        AI-->>Backend: Chunk (Command JSON)
        Backend-->>Frontend: Event: "command" (data: {"command": "A=(0,0)", "label": "A"})
        Frontend->>Frontend: ggbApplet.evalCommand("A=(0,0)")
    end

    Backend-->>Frontend: Event: "done"
    Frontend->>User: Show "Analysis Complete"
```

**Example Event Stream:**
```text
event: status
data: {"message": "Image received, starting analysis..."}

event: thought
data: {"content": "I see a right triangle labeled ABC."}

event: thought
data: {"content": "Setting B at (0,0) as the right angle."}

event: command
data: {"command": "B = (0, 0)", "label": "B", "description": "Right angle vertex"}

event: command
data: {"command": "A = (0, 4)", "label": "A", "description": "Top vertex"}

event: command
data: {"command": "C = (3, 0)", "label": "C", "description": "Bottom right vertex"}

event: command
data: {"command": "Polygon(A, B, C)", "label": "t1", "description": "Main triangle"}

event: done
data: {"summary": "Successfully reconstructed right triangle ABC."}
```
