// Import required packages
const express = require('express');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');

// Create Express app
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors()); // Allow frontend to communicate
app.use(express.json()); // Parse JSON data

// Database file path
const DB_FILE = path.join(__dirname, 'database.json');

// Helper function to read database
async function readDatabase() {
  try {
    const data = await fs.readFile(DB_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading database:', error);
    return { passes: [], lastId: 0 };
  }
}

// Helper function to write database
async function writeDatabase(data) {
  try {
    await fs.writeFile(DB_FILE, JSON.stringify(data, null, 2));
    return true;
  } catch (error) {
    console.error('Error writing database:', error);
    return false;
  }
}

// Helper function to generate Pass ID
function generatePassId(lastId) {
  const today = new Date();
  const dateStr = today.toISOString().split('T')[0].replace(/-/g, '');
  const newId = lastId + 1;
  return `GP-${dateStr}-${String(newId).padStart(3, '0')}`;
}

// ==================== STUDENT APIS ====================

// Create new gate pass
app.post('/api/passes', async (req, res) => {
  try {
    const { studentName, rollNumber, destination, reason, expectedReturnTime } = req.body;

    // Validation
    if (!studentName || !rollNumber || !destination || !reason || !expectedReturnTime) {
      return res.status(400).json({ 
        success: false, 
        message: 'All fields are required' 
      });
    }

    // Read current database
    const db = await readDatabase();

    // Generate new pass ID
    const passId = generatePassId(db.lastId);

    // Create new pass object
    const newPass = {
      id: passId,
      studentName: studentName.trim(),
      rollNumber: rollNumber.trim().toUpperCase(),
      destination: destination.trim(),
      reason: reason.trim(),
      expectedReturnTime,
      status: 'pending',
      submittedAt: new Date().toISOString(),
      moderatorRemarks: '',
      approvedBy: '',
      approvedAt: null,
      usedAt: null
    };

    // Add to database
    db.passes.push(newPass);
    db.lastId += 1;

    // Save database
    await writeDatabase(db);

    res.status(201).json({
      success: true,
      message: 'Gate pass created successfully',
      data: newPass
    });
  } catch (error) {
    console.error('Error creating pass:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// Get student's passes
app.get('/api/passes/student/:rollNumber', async (req, res) => {
  try {
    const { rollNumber } = req.params;
    const db = await readDatabase();

    const studentPasses = db.passes.filter(
      pass => pass.rollNumber.toLowerCase() === rollNumber.toLowerCase()
    );

    res.json({
      success: true,
      data: studentPasses
    });
  } catch (error) {
    console.error('Error fetching student passes:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// ==================== MODERATOR APIS ====================

// Get all pending passes
app.get('/api/passes/pending', async (req, res) => {
  try {
    const db = await readDatabase();
    const pendingPasses = db.passes.filter(pass => pass.status === 'pending');

    res.json({
      success: true,
      data: pendingPasses
    });
  } catch (error) {
    console.error('Error fetching pending passes:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// Get all passes
app.get('/api/passes/all', async (req, res) => {
  try {
    const db = await readDatabase();
    
    res.json({
      success: true,
      data: db.passes
    });
  } catch (error) {
    console.error('Error fetching all passes:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// Approve a pass
app.put('/api/passes/:id/approve', async (req, res) => {
  try {
    const { id } = req.params;
    const { moderatorName, remarks } = req.body;

    if (!moderatorName) {
      return res.status(400).json({
        success: false,
        message: 'Moderator name is required'
      });
    }

    const db = await readDatabase();
    const passIndex = db.passes.findIndex(pass => pass.id === id);

    if (passIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Pass not found'
      });
    }

    // Update pass
    db.passes[passIndex].status = 'approved';
    db.passes[passIndex].approvedBy = moderatorName;
    db.passes[passIndex].approvedAt = new Date().toISOString();
    db.passes[passIndex].moderatorRemarks = remarks || 'Approved';

    await writeDatabase(db);

    res.json({
      success: true,
      message: 'Pass approved successfully',
      data: db.passes[passIndex]
    });
  } catch (error) {
    console.error('Error approving pass:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// Reject a pass
app.put('/api/passes/:id/reject', async (req, res) => {
  try {
    const { id } = req.params;
    const { moderatorName, remarks } = req.body;

    if (!moderatorName || !remarks) {
      return res.status(400).json({
        success: false,
        message: 'Moderator name and remarks are required for rejection'
      });
    }

    const db = await readDatabase();
    const passIndex = db.passes.findIndex(pass => pass.id === id);

    if (passIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Pass not found'
      });
    }

    // Update pass
    db.passes[passIndex].status = 'rejected';
    db.passes[passIndex].approvedBy = moderatorName;
    db.passes[passIndex].approvedAt = new Date().toISOString();
    db.passes[passIndex].moderatorRemarks = remarks;

    await writeDatabase(db);

    res.json({
      success: true,
      message: 'Pass rejected',
      data: db.passes[passIndex]
    });
  } catch (error) {
    console.error('Error rejecting pass:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// ==================== GATEKEEPER APIS ====================

// Get pass by ID
app.get('/api/passes/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await readDatabase();

    const pass = db.passes.find(p => p.id === id);

    if (!pass) {
      return res.status(404).json({
        success: false,
        message: 'Pass not found'
      });
    }

    res.json({
      success: true,
      data: pass
    });
  } catch (error) {
    console.error('Error fetching pass:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// Verify pass by roll number
app.get('/api/passes/verify/:rollNumber', async (req, res) => {
  try {
    const { rollNumber } = req.params;
    const db = await readDatabase();

    const approvedPasses = db.passes.filter(
      pass => pass.rollNumber.toLowerCase() === rollNumber.toLowerCase() && 
              pass.status === 'approved' &&
              !pass.usedAt
    );

    if (approvedPasses.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No approved pass found for this student'
      });
    }

    res.json({
      success: true,
      data: approvedPasses
    });
  } catch (error) {
    console.error('Error verifying pass:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// Mark pass as used
app.put('/api/passes/:id/use', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await readDatabase();

    const passIndex = db.passes.findIndex(pass => pass.id === id);

    if (passIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Pass not found'
      });
    }

    if (db.passes[passIndex].status !== 'approved') {
      return res.status(400).json({
        success: false,
        message: 'Pass is not approved'
      });
    }

    if (db.passes[passIndex].usedAt) {
      return res.status(400).json({
        success: false,
        message: 'Pass already used'
      });
    }

    // Mark as used
    db.passes[passIndex].usedAt = new Date().toISOString();

    await writeDatabase(db);

    res.json({
      success: true,
      message: 'Pass marked as used',
      data: db.passes[passIndex]
    });
  } catch (error) {
    console.error('Error marking pass as used:', error);
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
  console.log(`📊 Database file: ${DB_FILE}`);
});