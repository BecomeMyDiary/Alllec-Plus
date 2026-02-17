import express from 'express';
import cors from 'cors';
import { google } from 'googleapis';
import dotenv from 'dotenv';
import db from './db.js';

// โหลดตัวแปรจาก .env
dotenv.config();
const app = express();
const PORT = process.env.PORT || 3000;

// ตั้งค่า OAuth2 Client
const oauth2Client = new google.auth.OAuth2(
  process.env.CLIENT_ID,
  process.env.CLIENT_SECRET,
  process.env.REDIRECT_URI
);

// ใช้ CORS + JSON
app.use(cors({
  origin: process.env.FRONTEND_URL,
  credentials: true
}));
app.use(express.json());


// ================== API ==================

// STEP 1: Login
app.get('/login', (req, res) => {
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'https://www.googleapis.com/auth/classroom.courses',
      'https://www.googleapis.com/auth/classroom.announcements',
      'https://www.googleapis.com/auth/classroom.courses.readonly',
      'https://www.googleapis.com/auth/classroom.rosters',
      'https://www.googleapis.com/auth/classroom.rosters.readonly',
      'https://www.googleapis.com/auth/classroom.profile.emails',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
      'https://www.googleapis.com/auth/classroom.coursework.me', 
      'https://www.googleapis.com/auth/classroom.coursework.students',
      'https://www.googleapis.com/auth/classroom.courseworkmaterials',
      'https://www.googleapis.com/auth/drive.readonly',
      'https://www.googleapis.com/auth/drive.metadata.readonly',
      'openid'
    ]
  });
  res.redirect(url);
});

// STEP 2: Callback
app.get('/oauth2callback', async (req, res) => {
  try {
    const { code } = req.query;

    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const userInfo = await oauth2.userinfo.get();
    const email = userInfo.data.email.toLowerCase();

    const access_token = tokens.access_token;
    const refresh_token = tokens.refresh_token || null;
    const expires_at = tokens.expiry_date
      ? new Date(tokens.expiry_date).toISOString()
      : null;

    const existing = await db('user_tokens')
      .where({ email })
      .first();

    if (existing) {
      // UPDATE
      await db('user_tokens')
        .where({ email })
        .update({
          access_token,
          refresh_token,
          expires_at
        });
    } else {
      // INSERT
      await db('user_tokens').insert({
        email,
        access_token,
        refresh_token,
        expires_at
      });
    }

    console.log(`✅ Token saved for ${email}`);
    return res.redirect(
      `${process.env.FRONTEND_URL}/classroom?email=${encodeURIComponent(email)}`
    );
  } catch (err) {
    console.error("❌ OAuth callback error:", err.response?.data || err);
    res.status(500).send("Authentication failed");
  }
});


// STEP 3: ดึง courses แบบสด ๆ (ไม่ต้อง sync DB)
app.get('/courses', async (req, res) => {
  try {
    const email = req.query.email;
    if (!email) return res.status(400).send("❌ Email is required");

    const user = await db('user_tokens')
      .where({ email })
      .first();

    if (!user) {
      return res.status(400).send("❌ No user tokens found, please login first");
    }

    oauth2Client.setCredentials({
      access_token: user.access_token,
      refresh_token: user.refresh_token,
      expiry_date: user.expires_at
        ? new Date(user.expires_at).getTime()
        : null
    });

    console.log("🔑 oauth2Client.credentials:", oauth2Client.credentials);

    const classroom = google.classroom({ version: 'v1', auth: oauth2Client });
    const result = await classroom.courses.list({
      courseStates: ['ACTIVE']
    });

  
    console.log("✅ Courses full data:", result.data.courses);
    res.json(result.data.courses || []);
  } catch (err) {
    console.error("❌ Error fetching courses:", err.response?.data || err);
    res.status(500).send("Failed to fetch courses");
  }
});

// STEP 4: ดึง students ของ course
app.get('/students', async (req, res) => {
  try {
    const { email, courseId } = req.query;
    if (!email || !courseId) return res.status(400).send("❌ Email & courseId are required");

    const user = await db('user_tokens')
      .where({ email })
      .first();

    if (!user) {
      return res.status(400).send("❌ No user tokens found, please login first");
    }

    oauth2Client.setCredentials({
      access_token: user.access_token,
      refresh_token: user.refresh_token,
      expiry_date: user.expires_at
        ? new Date(user.expires_at).getTime()
        : null
    });

    const classroom = google.classroom({ version: 'v1', auth: oauth2Client });
    const result = await classroom.courses.students.list({ courseId });

    

    
    res.json(result.data.students || []);
  } catch (err) {
    console.error("❌ Error fetching students:", err.response?.data || err);
    res.status(500).send("Failed to fetch students");
  }
});

// ดึงประกาศทั้งหมด
app.get('/announcements', async (req, res) => {
  try {
    const { email, courseId } = req.query;
    if (!email || !courseId) return res.status(400).send("❌ Email & courseId are required");

    const user = await db('user_tokens')
      .where({ email })
      .first();

    if (!user) {
      return res.status(400).send("❌ No user tokens found, please login first");
    }

    oauth2Client.setCredentials({
      access_token: user.access_token,
      refresh_token: user.refresh_token,
      expiry_date: user.expires_at
        ? new Date(user.expires_at).getTime()
        : null
    });

    const classroom = google.classroom({ version: 'v1', auth: oauth2Client });
    const result = await classroom.courses.announcements.list({ courseId });
    res.json(result.data.announcements || []);
  } catch (err) {
    console.error("❌ Error fetching announcements:", err.response?.data || err);
    res.status(500).send("Failed to fetch announcements");
  }
});

// ดึงงานในชั้นเรียน
app.get('/coursework', async (req, res) => {
  try {
    const { email, courseId } = req.query;
    if (!email || !courseId) return res.status(400).send("❌ Email & courseId are required");

    const user = await db('user_tokens')
      .where({ email })
      .first();

    if (!user) {
      return res.status(400).send("❌ No user tokens found, please login first");
    }

    oauth2Client.setCredentials({
      access_token: user.access_token,
      refresh_token: user.refresh_token,
      expiry_date: user.expires_at
        ? new Date(user.expires_at).getTime()
        : null
    });

    const classroom = google.classroom({ version: 'v1', auth: oauth2Client });
    const result = await classroom.courses.courseWork.list({ courseId });
    res.json(result.data.courseWork || []);
  } catch (err) {
    console.error("❌ Error fetching coursework:", err.response?.data || err);
    res.status(500).send("Failed to fetch coursework");
  }
});

// ดึง "เนื้อหาที่โพสต์" (course materials)
app.get('/materials', async (req, res) => {
  try {
    const { email, courseId } = req.query;
    if (!email || !courseId) return res.status(400).send("❌ Email & courseId are required");

    // ดึง token จาก DB
    const user = await db('user_tokens')
      .where({ email })
      .first();

    if (!user) {
      return res.status(400).send("❌ No user tokens found, please login first");
    }

    oauth2Client.setCredentials({
      access_token: user.access_token,
      refresh_token: user.refresh_token,
      expiry_date: user.expires_at
        ? new Date(user.expires_at).getTime()
        : null
    });

    const classroom = google.classroom({ version: 'v1', auth: oauth2Client });

    // ดึงเนื้อหาที่ครูโพสต์
    const result = await classroom.courses.courseWorkMaterials.list({
      courseId,
      orderBy: 'updateTime desc'
    });

    const materials = (result.data.courseWorkMaterial || []).map(item => ({
      id: item.id,
      title: item.title,
      description: item.description,
      materials: item.materials || [],  // ลิงก์หรือไฟล์ต่าง ๆ
      updateTime: item.updateTime
    }));

    res.json(materials);
  } catch (err) {
    console.error("❌ Error fetching materials:", err.response?.data || err);
    res.status(500).send("Failed to fetch materials");
  }
});

app.get('/drive/files', async (req, res) => {
  try {
    const { email,folderID } = req.query;
    if (!email) return res.status(400).send("❌ Email is required");

    // ดึง token จาก DB
    const user = await db('user_tokens')
      .where({ email })
      .first();

    if (!user) {
      return res.status(400).send("❌ No user tokens found, please login first");
    }

    oauth2Client.setCredentials({
      access_token: user.access_token,
      refresh_token: user.refresh_token,
      expiry_date: user.expires_at
        ? new Date(user.expires_at).getTime()
        : null
    });

    const drive = google.drive({ version: 'v3', auth: oauth2Client });

    // ดึงไฟล์จาก Google Drive
    const query = folderID ? `'${folderID}' in parents and trashed = false` : 'trashed = false';
    const result = await drive.files.list({
      q: query,
      pageSize: 100,
      fields: 'files(id, name, mimeType, webViewLink, parents)'
    });
    res.json(result.data.files || []);
  } catch (err) {
    console.error("❌ Error fetching Drive files:", err.response?.data || err);
    res.status(500).send("Failed to fetch Drive files");
  }

});

app.get('/drive/download', async (req, res) => {
  try {
    const { email, fileId } = req.query;
    if (!email || !fileId) return res.status(400).send("❌ Email & fileId are required");

    // ดึง token จาก DB
    const user = await db('user_tokens')
      .where({ email })
      .first();

    if (!user) {
      return res.status(400).send("❌ No user tokens found, please login first");
    }

    oauth2Client.setCredentials({
      access_token: user.access_token,
      refresh_token: user.refresh_token,
      expiry_date: user.expires_at
        ? new Date(user.expires_at).getTime()
        : null
    });
    
    const drive = google.drive({ version: 'v3', auth: oauth2Client });
    const file = await drive.files.get(
      { fileId, alt: 'media' },
      { responseType: 'stream' }
    );
    
    res.setHeader('Content-Disposition', `attachment; filename="${fileId}"`);
    file.data.pipe(res);
  } catch (err) {
    console.error("❌ Error downloading file:", err.response?.data || err);
    res.status(500).send("Failed to download file");
  }
});


// ========================================

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
