
import json
import os
import time
from app.config import PROMPT_STORAGE_PATH, IS_DEV

class PromptManager:
    _instance = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super(PromptManager, cls).__new__(cls)
            cls._instance.load_prompts()
        return cls._instance

    def load_prompts(self):
        """Loads prompts from the JSON file."""
        if not os.path.exists(PROMPT_STORAGE_PATH):
            raise FileNotFoundError(f"Prompts file not found at {PROMPT_STORAGE_PATH}")
        
        with open(PROMPT_STORAGE_PATH, 'r', encoding='utf-8') as f:
            self.data = json.load(f)

    def save_prompts(self):
        """Saves current state to JSON file. Only allowed in DEV mode."""
        if not IS_DEV:
            raise PermissionError("Prompt modification is not allowed in production.")
        
        with open(PROMPT_STORAGE_PATH, 'w', encoding='utf-8') as f:
            json.dump(self.data, f, indent=2, ensure_ascii=False)

    def get_prompt_data(self, version=None):
        """
        Returns a dict with 'content' (system) and 'user_content'.
        If version is None, returns the active version.
        """
        # Ensure fresh load in dev mode to catch manual edits
        if IS_DEV:
            self.load_prompts()

        if version is None:
            version = self.data.get("active_version", "default")
        
        version_data = self.data.get("versions", {}).get(version)
        if not version_data:
            # Fallback to default if active version is missing
            default_data = self.data.get("versions", {}).get("default", {})
            return {
                "content": default_data.get("content", ""),
                "user_content": default_data.get("user_content", "Analyze geometric image. Return JSON.")
            }
        
        return {
            "content": version_data.get("content", ""),
            "user_content": version_data.get("user_content", "Analyze geometric image. Return JSON.")
        }

    # Backward compatibility wrapper
    def get_system_prompt(self, version=None):
        return self.get_prompt_data(version)["content"]

    def list_versions(self):
        """Returns a list of available prompt versions."""
        if IS_DEV:
            self.load_prompts()
            
        return {
            "active": self.data.get("active_version"),
            "versions": [
                {"id": k, "name": v.get("name"), "description": v.get("description")} 
                for k, v in self.data.get("versions", {}).items()
            ]
        }

    def create_version(self, name, content, description="", user_content=None):
        """Creates a new prompt version."""
        if not IS_DEV:
            raise PermissionError("Action not allowed in production.")
            
        version_id = f"v{int(time.time())}"
        self.data["versions"][version_id] = {
            "name": name,
            "content": content,
            "user_content": user_content or "Analyze geometric image. Return JSON.",
            "description": description,
            "created_at": time.time()
        }
        self.save_prompts()
        return version_id

    def set_active_version(self, version_id):
        """Sets the active prompt version."""
        if not IS_DEV:
            raise PermissionError("Action not allowed in production.")
            
        if version_id not in self.data["versions"]:
            raise ValueError(f"Version {version_id} does not exist.")
            
        self.data["active_version"] = version_id
        self.save_prompts()

    def update_version(self, version_id, content, name=None, user_content=None):
        """Updates an existing prompt version."""
        if not IS_DEV:
            raise PermissionError("Action not allowed in production.")
            
        if version_id not in self.data["versions"]:
            raise ValueError(f"Version {version_id} does not exist.")
            
        self.data["versions"][version_id]["content"] = content
        if user_content is not None:
            self.data["versions"][version_id]["user_content"] = user_content
            
        if name:
            self.data["versions"][version_id]["name"] = name
            
        self.save_prompts()

