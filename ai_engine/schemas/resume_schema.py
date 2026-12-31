from pydantic import BaseModel, Field

class TailorResumeRequest(BaseModel):
    storage_path: str
    file_name: str
    jd: str = Field(..., description="Job description text to tailor the resume for")
    include_github_context: bool = Field(
        default=False,
        description="Whether the authenticated Node backend should prepare GitHub project context",
    )
    resume_id: str
    callback_url: str = Field(..., description="Callback URL to send the results after processing")



class JdRequest(BaseModel):
    text: str = Field(...,description="Job description text")
