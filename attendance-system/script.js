const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const startCameraBtn = document.getElementById('startCamera');
const takeAttendanceBtn = document.getElementById('takeAttendance');
const statusEl = document.getElementById('status');
const recordsEl = document.getElementById('records');

const studentForm = document.getElementById('studentForm');
const studentNameInput = document.getElementById('studentName');
const studentIdInput = document.getElementById('studentId');
const studentList = document.getElementById('studentList');
const selectStudent = document.getElementById('selectStudent');
const startStudentCameraBtn = document.getElementById('startStudentCamera');
const captureStudentFaceBtn = document.getElementById('captureStudentFace');
const addStudentBtn = document.getElementById('addStudentBtn');
const studentVideo = document.getElementById('studentVideo');

const teacherForm = document.getElementById('teacherForm');
const teacherNameInput = document.getElementById('teacherName');
const teacherIdInput = document.getElementById('teacherId');
const teacherList = document.getElementById('teacherList');

let stream;
let isOnline = navigator.onLine;

let students = [];
let teachers = [];
let attendanceRecords = [];

let studentStream;
let studentFaceDescriptor = null;

// Start student camera for face capture
async function startStudentCamera() {
    try {
        studentStream = await navigator.mediaDevices.getUserMedia({ video: true });
        studentVideo.srcObject = studentStream;
        studentVideo.style.display = 'block';
        startStudentCameraBtn.disabled = true;
        captureStudentFaceBtn.disabled = false;
        addStudentBtn.disabled = true;
    } catch (err) {
        alert('Error accessing camera for face capture: ' + err.message);
    }
}

// Capture face descriptor for student
async function captureStudentFace() {
    const detection = await faceapi.detectSingleFace(studentVideo, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptor();
    if (detection) {
        studentFaceDescriptor = detection.descriptor;
        alert('Face captured successfully. You can now add the student.');
        addStudentBtn.disabled = false;
        captureStudentFaceBtn.disabled = true;
        stopStudentCamera();
    } else {
        alert('No face detected. Please try again.');
    }
}

// Stop student camera
function stopStudentCamera() {
    if (studentStream) {
        studentStream.getTracks().forEach(track => track.stop());
        studentVideo.style.display = 'none';
        startStudentCameraBtn.disabled = false;
        captureStudentFaceBtn.disabled = true;
    }
}

// Override student form submit to include face descriptor
studentForm.addEventListener('submit', e => {
    e.preventDefault();
    const name = studentNameInput.value.trim();
    const id = studentIdInput.value.trim();
    if (!studentFaceDescriptor) {
        alert('Please capture the student\'s face before adding.');
        return;
    }
    if (name && id && !students.find(s => s.id === id)) {
        students.push({ name, id, descriptor: Array.from(studentFaceDescriptor) });
        saveStudents();
        updateStudentList();
        updateStudentSelect();
        studentForm.reset();
        studentFaceDescriptor = null;
        addStudentBtn.disabled = true;
    } else {
        alert('Student ID must be unique and fields cannot be empty.');
    }
});

// Modify takeAttendance to identify student by face recognition
async function takeAttendance() {
    const detections = await faceapi.detectAllFaces(video, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptors();
    if (detections.length === 0) {
        statusEl.textContent = 'No face detected. Please position yourself in front of the camera.';
        return;
    }
    if (students.length === 0) {
        alert('No students registered with face data.');
        return;
    }

    // Create labeled descriptors for face matcher
    const labeledDescriptors = students.map(student => {
        return new faceapi.LabeledFaceDescriptors(student.id, [new Float32Array(student.descriptor)]);
    });

    const maxDescriptorDistance = 0.6;
    const faceMatcher = new faceapi.FaceMatcher(labeledDescriptors, maxDescriptorDistance);

    let attendanceMarked = false;
    const now = new Date();

    detections.forEach(detection => {
        const bestMatch = faceMatcher.findBestMatch(detection.descriptor);
        if (bestMatch.label !== 'unknown') {
            const student = students.find(s => s.id === bestMatch.label);
            if (student) {
                const record = {
                    timestamp: now.toISOString(),
                    facesDetected: 1,
                    studentId: student.id,
                    studentName: student.name
                };
                saveAttendance(record);
                attendanceMarked = true;
                statusEl.textContent = `Attendance taken at ${now.toLocaleString()} for student ${student.name}`;
            }
        }
    });

    if (!attendanceMarked) {
        statusEl.textContent = 'No matching student face found.';
    }

    displayRecords();

    if (isOnline && attendanceMarked) {
        syncData();
    }
}

startStudentCameraBtn.addEventListener('click', startStudentCamera);
captureStudentFaceBtn.addEventListener('click', captureStudentFace);

// Load face-api models
async function loadModels() {
    statusEl.textContent = 'Loading models...';
    // Use correct path for weights from official repo CDN
    const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models/';
    await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
    await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
    await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);
    statusEl.textContent = 'Models loaded. Ready to start camera.';
}

// Start camera
async function startCamera() {
    try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
        video.srcObject = stream;
        startCameraBtn.disabled = true;
        takeAttendanceBtn.disabled = false;
        statusEl.textContent = 'Camera started. Click "Take Attendance" to mark attendance.';
    } catch (err) {
        statusEl.textContent = 'Error accessing camera: ' + err.message;
    }
}

// Take attendance
async function takeAttendance() {
    if (!selectStudent.value) {
        alert('Please select a student before taking attendance.');
        return;
    }
    const detections = await faceapi.detectAllFaces(video, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptors();
    if (detections.length > 0) {
        const now = new Date();
        const record = {
            timestamp: now.toISOString(),
            facesDetected: detections.length,
            studentId: selectStudent.value,
            studentName: students.find(s => s.id === selectStudent.value)?.name || ''
        };
        saveAttendance(record);
        displayRecords();
        statusEl.textContent = `Attendance taken at ${now.toLocaleString()}. Faces detected: ${detections.length} for student ${record.studentName}`;
        if (isOnline) {
            syncData();
        }
    } else {
        statusEl.textContent = 'No face detected. Please position yourself in front of the camera.';
    }
}

// Save to local storage
function saveAttendance(record) {
    attendanceRecords.push(record);
    localStorage.setItem('attendanceRecords', JSON.stringify(attendanceRecords));
}

// Display records
function displayRecords() {
    attendanceRecords = JSON.parse(localStorage.getItem('attendanceRecords')) || [];
    recordsEl.innerHTML = '';
    attendanceRecords.forEach(record => {
        const li = document.createElement('li');
        li.textContent = `Time: ${new Date(record.timestamp).toLocaleString()}, Student: ${record.studentName}, Faces: ${record.facesDetected}`;
        recordsEl.appendChild(li);
    });
}

// Sync data when online
function syncData() {
    // Simulate syncing to server
    console.log('Syncing data to server...');
    // In real app, send to backend
    alert('Data synced to server (simulated).');
}

// Check online status
window.addEventListener('online', () => {
    isOnline = true;
    statusEl.textContent += ' (Online - data will sync)';
    syncData();
});

window.addEventListener('offline', () => {
    isOnline = false;
    statusEl.textContent += ' (Offline - data stored locally)';
});

// Save and load students
function saveStudents() {
    localStorage.setItem('students', JSON.stringify(students));
}

function loadStudents() {
    students = JSON.parse(localStorage.getItem('students')) || [];
    updateStudentList();
    updateStudentSelect();
}

function updateStudentList() {
    studentList.innerHTML = '';
    students.forEach(student => {
        const li = document.createElement('li');
        li.textContent = `${student.name} (ID: ${student.id})`;
        studentList.appendChild(li);
    });
}

function updateStudentSelect() {
    selectStudent.innerHTML = '<option value="">-- Select Student --</option>';
    students.forEach(student => {
        const option = document.createElement('option');
        option.value = student.id;
        option.textContent = student.name;
        selectStudent.appendChild(option);
    });
}

// Save and load teachers
function saveTeachers() {
    localStorage.setItem('teachers', JSON.stringify(teachers));
}

function loadTeachers() {
    teachers = JSON.parse(localStorage.getItem('teachers')) || [];
    updateTeacherList();
}

function updateTeacherList() {
    teacherList.innerHTML = '';
    teachers.forEach(teacher => {
        const li = document.createElement('li');
        li.textContent = `${teacher.name} (ID: ${teacher.id})`;
        teacherList.appendChild(li);
    });
}

// Event listeners for forms
studentForm.addEventListener('submit', e => {
    e.preventDefault();
    const name = studentNameInput.value.trim();
    const id = studentIdInput.value.trim();
    if (name && id && !students.find(s => s.id === id)) {
        students.push({ name, id });
        saveStudents();
        updateStudentList();
        updateStudentSelect();
        studentForm.reset();
    } else {
        alert('Student ID must be unique and fields cannot be empty.');
    }
});

teacherForm.addEventListener('submit', e => {
    e.preventDefault();
    const name = teacherNameInput.value.trim();
    const id = teacherIdInput.value.trim();
    if (name && id && !teachers.find(t => t.id === id)) {
        teachers.push({ name, id });
        saveTeachers();
        updateTeacherList();
        teacherForm.reset();
    } else {
        alert('Teacher ID must be unique and fields cannot be empty.');
    }
});

// Initialize
loadModels();
loadStudents();
loadTeachers();
displayRecords();

startCameraBtn.addEventListener('click', startCamera);
takeAttendanceBtn.addEventListener('click', takeAttendance);

// Tab switching logic
const tabButtons = document.querySelectorAll('.tab-button');
const tabContents = document.querySelectorAll('.tab-content');

tabButtons.forEach(button => {
    button.addEventListener('click', () => {
        tabButtons.forEach(btn => btn.classList.remove('active'));
        tabContents.forEach(content => content.classList.remove('active'));

        button.classList.add('active');
        const tab = button.getAttribute('data-tab');
        document.getElementById(tab).classList.add('active');
    });
});
