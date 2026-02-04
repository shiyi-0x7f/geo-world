# GeoGebra + AI Drawing Web App - Developer Documentation

## 1. Project Overview
**Goal**: Build a web application that allows users to upload or paste images (e.g., geometry problems, hand-drawn sketches). The system uses a Vision Language Model (AI) to analyze the image, interpret the geometric intent, and generate precise GeoGebra commands. These commands are automatically executed in an embedded GeoGebra applet to reconstruct the diagram.

## 2. System Architecture

### 2.1 High-Level Data Flow
1.  **User Action**: Uploads file or pastes image from clipboard.
2.  **Frontend**: Displays preview, converts image to Base64/Blob, sends to Backend via **SSE (Server-Sent Events)** for real-time feedback.
3.  **Backend**: Receives image, constructs a prompt for the AI Model.
4.  **AI Service**: 
    -   **Semantic Analysis**: Identifies shapes and relationships.
    -   **Coordinate Planning**: Maps shapes to a normalized coordinate system.
    -   **Command Generation**: Outputs GeoGebra commands.
5.  **Streaming Response**: Backend streams commands back to Frontend as they are generated.
6.  **Visualization**: Frontend injects commands into the GeoGebra Applet API (`ggbApplet.evalCommand`) step-by-step.

## 3. Technology Stack

### Frontend
-   **Framework**: Next.js (React) - for robust state management and modern tooling.
-   **Styling**: TailwindCSS - for rapid, responsive UI development.
-   **Core Library**: `react-geogebra` (or direct embedding of GeoGebra Deploy library).
-   **State**: React Context or Zustand for managing command history and app state.

### Backend
-   **Framework**: FastAPI (Python) - high performance, easy integration with AI libraries.
-   **AI Integration**: OpenAI SDK (GPT-4o) or Google Gen AI SDK (Gemini 1.5 Pro/Flash).
    -   *Note*: These models have strong vision capabilities required for interpreting diagrams.
-   **Deployment**: Vercel (Frontend) + Render/Railway (Backend) or Dockerized container.

## 4. Functional Specification

### 4.1 Frontend Features
1.  **Smart Image Input**
    -   **Clipboard Paste**: Listen for `Ctrl+V` events to instantly capture images.
    -   **Drag & Drop**: Intuitive upload zone.
    -   **Preview**: Show the user what is being processed.
2.  **GeoGebra Board**
    -   **Interactive Canvas**: Full pan/zoom/select capabilities.
    -   **Two-way Sync**: 
        -   **Script -> Canvas**: Commands execute to update usage.
        -   **Canvas -> Script**: Listen to `GenericUpdateListener` to update the command list when users drag points.
3.  **Command Console**
    -   **Live Execution Logs**: Show commands as they are executed (e.g., `A = (2, 3)`).
    -   **Robust Error Handling**: Wrap `ggbApplet.evalCommand` in try-catch blocks. If a command fails (AI Hallucination), log the error and skip/alert without breaking the app.
    -   **Manual Override**: Allow users to edit commands before or after execution.

### 4.2 Backend Capabilities
1.  **Image Processing Pipeline**
    -   Resize/optimize images if too large before sending to AI to reduce latency.
2.  **Advanced Prompt Engineering**
    -   **Chain of Thought (CoT)**: Require AI to output logic in steps:
        1.  *Semantic Analysis*: "I see an isosceles triangle ABC with AB=AC."
        2.  *Coordinate Planning*: "Let A be at (0,3), B at (-2,0), C at (2,0)."
        3.  *Command Generation*: `A=(0,3)`, `B=(-2,0)`, `C=(2,0)`, `Polygon(A,B,C)`.
    -   **Coordinate Normalization**: Strictly enforce coordinates within visible range $[-5, 5]$ to prevent shapes from appearing off-screen.
    -   **Dynamic Elements**: Encourage use of dynamic points (e.g., `Point(xAxis)`) where appropriate, rather than fixed coordinates.
    -   **Structured Output**: Use **Pydantic** models / OpenAI JSON mode to guarantee valid JSON response structure.

## 5. API Interface

### `POST /api/v1/analyze` (Streamed)
-   **Request**: `Multipart/Form-Data` (image file)
-   **Response Type**: `text/event-stream` (SSE)
-   **Structure**:
    -   Event: `thought` -> "Detected triangle ABC..."
    -   Event: `command` -> "A=(0,0)"
    -   Event: `command` -> "B=(3,0)"
    -   Event: `done` -> Summary stats.

## 6. Constraints & Limitations
-   **Handwritten Text**: MVP focuses on printed geometric diagrams. Handwritten labels may have lower accuracy.
-   **3D Geometry**: MVP is restricted to **2D Euclidean Geometry**. 3D commands are explicitly out of scope for Phase 1.
-   **Complex Proofs**: The system draws the figure; it does not solve the geometric proof.

## 7. Development Roadmap

### Phase 1: Proof of Concept (MVP)
-   [ ] Basic Next.js page with `react-geogebra`.
-   [ ] FastAPI server with SSE streaming support.
-   [ ] Prompt engineering with CoT and Coordinate Normalization.
-   [ ] Hardcoded AI response test (Verify streaming).
-   [ ] Real AI integration with error handling.

### Phase 2: User Experience
-   [ ] Loading skeletons and progress bars.
-   [ ] Error handling (e.g., "Could not detect shapes").
-   [ ] Layout improvements (Split view: Image | Canvas).

### Phase 3: Advanced Features
-   [ ] "Update" mode: User highlights part of image to redraw.
-   [ ] History: Save previous drawings.
-   [ ] Export: Download `.ggb` file.
