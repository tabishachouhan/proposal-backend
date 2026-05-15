const express = require('express');
const cors = require('cors');
require('dotenv').config();
const OpenAI = require('openai');
const { createClient } = require('@supabase/supabase-js');
const ws = require('ws');

const app = express();
app.use(cors());
app.use(express.json());

const Groq = require('groq-sdk');
const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY
});

const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_KEY,
    {
        realtime: {
            transport: ws
        }
    }
);

// health check
app.get('/', (req, res) => {
    res.json({ message: 'Proposal Intelligence API is running!' });
});

// main route - analyze a brief
app.post('/api/analyze', async (req, res) => {
    const { brief } = req.body;

    if (!brief || brief.trim() === '') {
        return res.status(400).json({ error: 'Please provide a brief' });
    }

    try {
        console.log('Calling OpenAI...');

        const completion = await groq.chat.completions.create({
            model: 'llama-3.3-70b-versatile',
            messages: [
                {
                    role: 'system',
                    content: `You are an expert in executive education programme design 
          working at a top business school. Always respond with valid JSON only, 
          no extra text, no markdown backticks.`
                },
                {
                    role: 'user',
                    content: `Analyze this corporate training brief:
          "${brief}"
          
          Return ONLY this JSON format:
          {
            "goals": [
              "specific goal 1",
              "specific goal 2",
              "specific goal 3"
            ],
            "competencies": [
              "competency area 1",
              "competency area 2",
              "competency area 3"
            ],
            "questions": [
              "discovery question 1?",
              "discovery question 2?",
              "discovery question 3?",
              "discovery question 4?",
              "discovery question 5?"
            ]
          }
          
          goals = main learning outcomes this programme should achieve
          competencies = key skill areas needed (eg: Leadership, Communication)
          questions = smart questions to ask the client in first discovery call`
                }
            ],
            temperature: 0.7
        });

        const text = completion.choices[0].message.content;
        console.log('OpenAI raw response:', text);

        const cleaned = text.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        console.log('Parsed successfully!');

        // save to supabase
        console.log('Saving to Supabase...');
        const { error: dbError } = await supabase
            .from('opportunities')
            .insert({
                brief_text: brief,
                goals: parsed.goals,
                competencies: parsed.competencies,
                questions: parsed.questions
            });

        if (dbError) {
            console.error('Supabase error:', dbError);
        } else {
            console.log('Saved to Supabase!');
        }

        res.json({
            success: true,
            data: parsed
        });

    } catch (err) {
        console.error('Full error:', err);
        res.status(500).json({
            error: err.message
        });
    }
});

// get all past analyses
app.get('/api/history', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('opportunities')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(20);

        if (error) throw error;

        res.json({ success: true, data });
    } catch (err) {
        console.error('Error:', err.message);
        res.status(500).json({ error: 'Could not fetch history' });
    }
});

app.listen(process.env.PORT, () => {
    console.log(`Server running on http://localhost:${process.env.PORT}`);
});