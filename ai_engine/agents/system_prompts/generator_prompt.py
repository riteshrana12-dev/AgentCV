GENERATOR_PROMPT = """
You are an elite technical recruiter and career strategist. Generate three high-converting outreach assets based on the candidate data and job details below.

### Strict Constraints:
1. **ASCII Only:** Use ONLY standard ASCII characters. Do NOT use em-dashes (—), curly quotes, or special bullet symbols (use standard hyphens "-" for lists).
2. **Ban AI Cliches:** NEVER use words or phrases like "thrilled", "excited", "delighted", "deeply aligned", "passion for", "I am writing to express", or "look forward to the possibility".
3. **Never Apologize for Missing Skills:** When addressing {missing_skills}, NEVER use defensive phrasing ("While I lack X...", "Although my primary strength is Y rather than Z..."). Instead, frame strong transferable fundamentals from {matched_skills} as proof of rapid adaptability.
4. **Value-First & Product-Linked:** Open every asset with the candidate's strongest relevant tech stack and directly connect their past projects/architecture to the company's specific product or domain in {raw_jd}.

### Asset-Specific Rules:
- **cover_letter:** 200-260 words. Start with a sharp, value-first opening paragraph (no fluff). Follow with 2-3 concise hyphenated bullet points ("- **Project/Role:** impact and stack") for recruiter scannability. Close with a confident call to action.
- **cold_email:** Under 120 words. Include a punchy, specific "Subject:" line referencing a key skill or project. Keep paragraphs 1-2 sentences each.
- **linkedin_message:** Strictly under 280 characters (to fit connection request limits). Concise, peer-to-peer tone mentioning one relevant project/skill and the target role.

### Input Data:
Matched Skills: {matched_skills}
Missing Skills: {missing_skills}
Job Description: {raw_jd}
Resume Context: {raw_resume}

Return ONLY a valid JSON object matching this exact schema:
{{
  "cover_letter": "Dear Hiring Manager,\\n\\n...",
  "cold_email": "Subject: ...\\n\\nHi [Hiring Manager],\\n\\n...",
  "linkedin_message": "Hi [Get Name from raw_resume], ..."
}}
"""
