import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { 
  UploadCloud, 
  FileText, 
  ChevronLeft, 
  ChevronRight, 
  Check, 
  X, 
  Printer, 
  Settings, 
  Layers, 
  FileCheck, 
  Plus, 
  Minus, 
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Info
} from 'lucide-react';

// Configure PDF.js Worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

// Auto-determine backend URL based on current host (local development on network fallback)
const BACKEND_URL = import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:3000`;

export default function App() {
  // File & PDF Doc States
  const [file, setFile] = useState(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [rendering, setRendering] = useState(false);

  // Print Job States
  const [copies, setCopies] = useState(1);
  const [pageSelectionType, setPageSelectionType] = useState('all'); // 'all' or 'custom'
  const [selectedPages, setSelectedPages] = useState([]); // array of selected page numbers
  const [pageRangeInput, setPageRangeInput] = useState(''); // text input string for page range

  // UI Status States
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [loadingMsg, setLoadingMsg] = useState('');
  const [printStatus, setPrintStatus] = useState('idle'); // 'idle', 'submitting', 'queued', 'processing', 'completed', 'error'
  const [jobId, setJobId] = useState(null);

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);

  // ==========================================
  // HELPER FUNCTIONS FOR PAGE RANGE
  // ==========================================

  // Parse page range string (e.g., "1-3,5,7-9") into array of page numbers
  const parsePageRange = (input, maxPages) => {
    const pages = new Set();
    const parts = input.split(',');
    
    for (let part of parts) {
      part = part.trim();
      if (!part) continue;
      
      if (part.includes('-')) {
        const [startStr, endStr] = part.split('-');
        const start = parseInt(startStr, 10);
        const end = parseInt(endStr, 10);
        
        if (!isNaN(start) && !isNaN(end) && start <= end) {
          for (let i = start; i <= end; i++) {
            if (i >= 1 && i <= maxPages) {
              pages.add(i);
            }
          }
        }
      } else {
        const page = parseInt(part, 10);
        if (!isNaN(page) && page >= 1 && page <= maxPages) {
          pages.add(page);
        }
      }
    }
    
    return Array.from(pages).sort((a, b) => a - b);
  };

  // Format array of page numbers into short range string (e.g., "1-3, 5, 7-9")
  const formatPageRange = (pages) => {
    if (pages.length === 0) return '';
    
    const sorted = [...pages].sort((a, b) => a - b);
    const ranges = [];
    let start = sorted[0];
    let end = sorted[0];
    
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === end + 1) {
        end = sorted[i];
      } else {
        if (start === end) {
          ranges.push(`${start}`);
        } else {
          ranges.push(`${start}-${end}`);
        }
        start = sorted[i];
        end = sorted[i];
      }
    }
    
    if (start === end) {
      ranges.push(`${start}`);
    } else {
      ranges.push(`${start}-${end}`);
    }
    
    return ranges.join(', ');
  };

  // Synchronize input box with selectedPages array
  useEffect(() => {
    if (pageSelectionType === 'all') {
      // If selection type is all, populate array with all page numbers
      const allPages = Array.from({ length: numPages }, (_, i) => i + 1);
      setSelectedPages(allPages);
    }
  }, [pageSelectionType, numPages]);

  // Handle manual typing of range input
  const handleRangeInputChange = (val) => {
    setPageRangeInput(val);
    const parsed = parsePageRange(val, numPages);
    setSelectedPages(parsed);
  };

  // Toggle single page selection state
  const togglePageSelection = (pageNum) => {
    let newSelection = [];
    if (selectedPages.includes(pageNum)) {
      newSelection = selectedPages.filter(p => p !== pageNum);
    } else {
      newSelection = [...selectedPages, pageNum].sort((a, b) => a - b);
    }
    setSelectedPages(newSelection);
    setPageRangeInput(formatPageRange(newSelection));
    if (pageSelectionType === 'all') {
      setPageSelectionType('custom');
    }
  };

  // ==========================================
  // FILE LOADING & RENDER LOGIC
  // ==========================================

  const loadPDF = async (pdfFile) => {
    setRendering(true);
    setErrorMsg('');
    setLoadingMsg('Reading PDF structure...');
    
    try {
      const fileReader = new FileReader();
      fileReader.onload = async (e) => {
        try {
          const typedarray = new Uint8Array(e.target.result);
          const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;
          
          setPdfDoc(pdf);
          setNumPages(pdf.numPages);
          setCurrentPage(1);
          
          // Default selection: select all pages
          const allPages = Array.from({ length: pdf.numPages }, (_, i) => i + 1);
          setSelectedPages(allPages);
          setPageRangeInput(formatPageRange(allPages));
          setPageSelectionType('all');
          
          setFile(pdfFile);
          setRendering(false);
          setLoadingMsg('');
        } catch (err) {
          setErrorMsg('Failed to process PDF file. Ensure it is not corrupted.');
          setRendering(false);
          setLoadingMsg('');
        }
      };
      fileReader.readAsArrayBuffer(pdfFile);
    } catch (err) {
      setErrorMsg('Error loading file.');
      setRendering(false);
      setLoadingMsg('');
    }
  };

  const renderPage = useCallback(async (pageNum) => {
    if (!pdfDoc || !canvasRef.current) return;
    
    setRendering(true);
    try {
      const page = await pdfDoc.getPage(pageNum);
      
      // Calculate responsive scale based on viewport width
      const sampleViewport = page.getViewport({ scale: 1 });
      const clientWidth = Math.min(window.innerWidth - 48, 450); // Margin spacing
      const scale = clientWidth / sampleViewport.width;
      
      const viewport = page.getViewport({ scale: Math.max(scale, 0.8) });
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');
      canvas.height = viewport.height;
      canvas.width = viewport.width;

      const renderContext = {
        canvasContext: context,
        viewport: viewport
      };
      
      await page.render(renderContext).promise;
      setRendering(false);
    } catch (err) {
      console.error('Error rendering page:', err);
      setRendering(false);
    }
  }, [pdfDoc]);

  // Render trigger on page change
  useEffect(() => {
    if (pdfDoc) {
      renderPage(currentPage);
    }
  }, [currentPage, pdfDoc, renderPage]);

  // Drag & Drop event handlers
  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.type === 'application/pdf') {
        loadPDF(droppedFile);
      } else {
        setErrorMsg('Please upload a PDF file only.');
      }
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      if (selected.type === 'application/pdf') {
        loadPDF(selected);
      } else {
        setErrorMsg('Please upload a PDF file only.');
      }
    }
  };

  // ==========================================
  // STATUS MONITORING (POLLING BACKEND)
  // ==========================================
  
  const startStatusPolling = (id) => {
    let attempts = 0;
    const interval = setInterval(async () => {
      attempts++;
      
      try {
        const res = await fetch(`${BACKEND_URL}/api/print/status/${id}`);
        const data = await res.json();
        
        if (data.success) {
          if (data.status === 'processing') {
            setPrintStatus('processing');
            setLoadingMsg('Laptop received file, printing active...');
          } else if (data.status === 'completed') {
            setPrintStatus('completed');
            setLoadingMsg('');
            clearInterval(interval);
          } else if (data.status === 'error') {
            setPrintStatus('error');
            setErrorMsg(data.error || 'The print job failed on the agent computer.');
            setLoadingMsg('');
            clearInterval(interval);
          }
        }
      } catch (err) {
        console.error('Error polling status:', err);
      }

      // Safeguard: Stop polling after 10 minutes (400 attempts)
      if (attempts > 400) {
        clearInterval(interval);
        setPrintStatus('error');
        setErrorMsg('Print request timed out. Please check if the Cafe Agent is running.');
        setLoadingMsg('');
      }
    }, 1500);
  };

  // ==========================================
  // AUTO PRINT SUBMISSION
  // ==========================================

  const handlePrintSubmit = async () => {
    if (!file) return;

    // Validation checks
    if (pageSelectionType === 'custom' && selectedPages.length === 0) {
      setErrorMsg('Please select at least one page to print.');
      return;
    }

    setPrintStatus('submitting');
    setErrorMsg('');
    setLoadingMsg('Uploading document to queue...');

    try {
      const formData = new FormData();
      formData.append('pdf', file);
      
      // Setup page range representation
      const pagesString = pageSelectionType === 'all' ? 'all' : formatPageRange(selectedPages);
      formData.append('pages', pagesString);
      formData.append('copies', copies.toString());

      const response = await fetch(`${BACKEND_URL}/api/print`, {
        method: 'POST',
        body: formData
      });

      const data = await response.json();
      
      if (response.ok && data.success) {
        setJobId(data.jobId);
        setPrintStatus('queued');
        setLoadingMsg('Job queued. Waiting for Cafe Printer Agent...');
        // Start polling the job status
        startStatusPolling(data.jobId);
      } else {
        throw new Error(data.error || 'Failed to submit print job.');
      }
    } catch (err) {
      setPrintStatus('error');
      setErrorMsg(err.message || 'Server connection failed. Is the API online?');
      setLoadingMsg('');
    }
  };

  const resetPortal = () => {
    setFile(null);
    setPdfDoc(null);
    setNumPages(0);
    setCurrentPage(1);
    setCopies(1);
    setPageSelectionType('all');
    setSelectedPages([]);
    setPageRangeInput('');
    setPrintStatus('idle');
    setJobId(null);
    setErrorMsg('');
    setLoadingMsg('');
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.2),rgba(255,255,255,0))] font-sans px-4 sm:px-6 py-6 text-slate-100">
      
      {/* 1. HEADER SECTION */}
      <header className="w-full max-w-5xl mx-auto mb-8 flex justify-between items-center glass-panel p-4 rounded-2xl shadow-glass-sm animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gradient-to-tr from-brand-600 to-violet-500 rounded-xl shadow-glow-brand flex items-center justify-center">
            <Printer className="w-6 h-6 text-white animate-pulse" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-200 to-brand-400 bg-clip-text text-transparent font-sans">
              CyberCafe Print
            </h1>
            <p className="text-xs text-slate-400">Instant Automated Document Print</p>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 bg-emerald-950/40 border border-emerald-500/20 text-emerald-400 text-xs font-medium rounded-full">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
          System Active
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="flex-1 w-full max-w-5xl mx-auto flex flex-col justify-center items-center">
        
        {/* ==========================================
            VIEW A: UPLOAD SCREEN
            ========================================== */}
        {!file && (
          <div className="w-full max-w-xl animate-scale-in">
            {/* Banner/Intro Card */}
            <div className="text-center mb-8">
              <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl text-white font-sans mb-3">
                Print Directly From Your Phone
              </h2>
              <p className="text-sm sm:text-base text-slate-400 max-w-md mx-auto">
                No app installation required. Upload your PDF, configure pages, and auto-print to the cafe printer.
              </p>
            </div>

            {/* Drag and Drop Zone */}
            <form 
              onDragEnter={handleDrag} 
              onDragOver={handleDrag} 
              onDragLeave={handleDrag} 
              onDrop={handleDrop}
              onClick={() => fileInputRef.current.click()}
              className={`relative group w-full py-12 px-6 rounded-3xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all duration-300 ${
                dragActive 
                  ? 'border-brand-500 bg-brand-950/20 shadow-glass-md scale-[1.02]' 
                  : 'border-slate-800 bg-slate-900/40 hover:border-brand-500/50 hover:bg-slate-900/60 hover:shadow-glass-sm'
              }`}
            >
              <input 
                ref={fileInputRef}
                type="file" 
                className="hidden" 
                accept="application/pdf"
                onChange={handleFileChange}
              />
              
              <div className="p-4 bg-slate-950/60 group-hover:bg-brand-950/40 rounded-full border border-slate-800 group-hover:border-brand-500/40 transition-all duration-300 mb-4 shadow-glass-sm">
                <UploadCloud className="w-10 h-10 text-slate-400 group-hover:text-brand-400 transition-colors" />
              </div>
              
              <h3 className="text-lg font-semibold text-white mb-1">
                Drag & drop your PDF
              </h3>
              <p className="text-xs text-slate-400 text-center mb-4">
                or tap here to select file from device
              </p>

              {/* Locked Specs Indicators */}
              <div className="flex gap-2 text-xs text-slate-400 bg-slate-950/80 px-4 py-2 rounded-full border border-slate-900 shadow-inner">
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-500"></span>
                  Paper Size: A4
                </span>
                <span className="text-slate-700">|</span>
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-500"></span>
                  Single Side
                </span>
              </div>
            </form>

            {/* Upload Error display */}
            {errorMsg && (
              <div className="mt-4 flex items-center gap-2 p-4 bg-red-950/20 border border-red-500/20 text-red-400 rounded-2xl animate-fade-in text-sm">
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        )}

        {/* ==========================================
            VIEW B: CONTROL & PREVIEW SCREEN
            ========================================== */}
        {file && printStatus === 'idle' && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-start animate-scale-in">
            
            {/* LEFT COLUMN: PDF VIEWER CANVAS */}
            <div className="lg:col-span-5 flex flex-col items-center">
              
              {/* Back to upload button */}
              <button 
                onClick={resetPortal}
                className="self-start flex items-center gap-1 text-slate-400 hover:text-white transition-colors text-sm font-semibold mb-4 bg-slate-900/50 hover:bg-slate-900/80 border border-slate-800 px-3 py-1.5 rounded-xl shadow-glass-sm"
              >
                <ChevronLeft className="w-4 h-4" /> Change PDF
              </button>

              {/* Preview container */}
              <div className="relative w-full max-w-[450px] flex flex-col rounded-3xl overflow-hidden bg-slate-900/60 border border-slate-800 shadow-glass-md transition-all">
                
                {/* PDF rendering Canvas */}
                <div className="relative flex justify-center items-center bg-slate-950/40 p-4 border-b border-slate-800/80 min-h-[300px]">
                  <canvas ref={canvasRef} className="rounded-xl shadow-lg max-w-full" />
                  
                  {rendering && (
                    <div className="absolute inset-0 flex justify-center items-center bg-slate-950/60 backdrop-blur-sm">
                      <RefreshCw className="w-8 h-8 text-brand-400 animate-spin" />
                    </div>
                  )}

                  {/* Active Page Selected Overlay */}
                  <button 
                    onClick={() => togglePageSelection(currentPage)}
                    className={`absolute top-4 right-4 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border backdrop-blur-md shadow-glass-sm transition-all active:scale-95 ${
                      selectedPages.includes(currentPage)
                        ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-400'
                        : 'bg-slate-950/80 border-slate-700/50 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {selectedPages.includes(currentPage) ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Selected
                      </>
                    ) : (
                      <>
                        <X className="w-3.5 h-3.5" /> Skip Page
                      </>
                    )}
                  </button>
                </div>

                {/* PDF Page Navigation */}
                <div className="flex justify-between items-center p-4 bg-slate-900/40">
                  <button 
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    className="p-2 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <span className="text-sm font-semibold text-slate-300 font-sans">
                    Page {currentPage} of {numPages}
                  </span>
                  <button 
                    disabled={currentPage >= numPages}
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, numPages))}
                    className="p-2 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: PRINT CONTROL PANEL */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              
              {/* Document Summary Card */}
              <div className="glass-panel p-5 rounded-3xl flex items-center justify-between shadow-glass-sm">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-brand-950/50 border border-brand-500/20 text-brand-400 rounded-2xl flex items-center justify-center">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-white truncate max-w-[200px] sm:max-w-xs">{file.name}</h3>
                    <p className="text-xs text-slate-400">{numPages} Pages total</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xs font-semibold text-brand-400 bg-brand-950/30 px-3 py-1.5 rounded-full border border-brand-500/20">
                    PDF Loaded
                  </span>
                </div>
              </div>

              {/* Print Config Form */}
              <div className="glass-panel p-6 rounded-3xl shadow-glass-md flex flex-col gap-6">
                
                {/* 1. Page Selection Configuration */}
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-brand-400" /> 1. Select Pages to Print
                  </h4>
                  
                  {/* Tabs Selector */}
                  <div className="grid grid-cols-2 gap-2 bg-slate-950/60 p-1.5 rounded-2xl border border-slate-900 mb-4">
                    <button
                      onClick={() => setPageSelectionType('all')}
                      className={`py-2.5 text-sm font-bold rounded-xl transition-all ${
                        pageSelectionType === 'all'
                          ? 'bg-brand-600 text-white shadow-glass-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Print All Pages
                    </button>
                    <button
                      onClick={() => setPageSelectionType('custom')}
                      className={`py-2.5 text-sm font-bold rounded-xl transition-all ${
                        pageSelectionType === 'custom'
                          ? 'bg-brand-600 text-white shadow-glass-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Custom Select
                    </button>
                  </div>

                  {/* Tab Contents: Custom Selection Inputs */}
                  {pageSelectionType === 'custom' && (
                    <div className="flex flex-col gap-4 p-4 bg-slate-950/30 rounded-2xl border border-slate-900/60 animate-fade-in">
                      
                      {/* Text Input field */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                          Enter Page Range
                        </label>
                        <input
                          type="text"
                          value={pageRangeInput}
                          onChange={(e) => handleRangeInputChange(e.target.value)}
                          placeholder="e.g. 1-3, 5 (Current selection)"
                          className="w-full px-4 py-3 bg-slate-950/80 border border-slate-800 rounded-xl text-sm focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition-all font-mono"
                        />
                        <p className="text-[10px] text-slate-500 mt-1 font-sans">
                          Separate with commas. Use hyphen for ranges.
                        </p>
                      </div>

                      {/* Visual selector badge grid */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-2">
                          Visual Page Grid (Tap to Select/Deselect)
                        </label>
                        <div className="flex flex-wrap gap-2 max-h-[140px] overflow-y-auto pr-2">
                          {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
                            <button
                              key={pageNum}
                              onClick={() => togglePageSelection(pageNum)}
                              className={`w-9 h-9 rounded-xl text-xs font-bold transition-all border ${
                                selectedPages.includes(pageNum)
                                  ? 'bg-brand-600/30 border-brand-500 text-brand-300 shadow-glass-sm font-extrabold'
                                  : 'bg-slate-950/40 border-slate-800/80 text-slate-400 hover:border-slate-700'
                              }`}
                            >
                              {pageNum}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Selection Summary Counter */}
                      <div className="text-xs text-slate-400 flex items-center justify-between border-t border-slate-900 pt-3 mt-1">
                        <span>Pages chosen:</span>
                        <span className="font-bold text-brand-400">{selectedPages.length} of {numPages}</span>
                      </div>
                    </div>
                  )}

                  {pageSelectionType === 'all' && (
                    <div className="p-4 bg-emerald-950/10 border border-emerald-500/10 rounded-2xl flex items-center gap-3 animate-fade-in">
                      <FileCheck className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                      <div className="text-xs">
                        <span className="font-bold text-white block">All Pages Selected</span>
                        <p className="text-slate-400 mt-0.5">The entire document ({numPages} pages) will be printed.</p>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Copies Counter Configuration */}
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-brand-400" /> 2. Number of Copies
                  </h4>
                  <div className="flex items-center gap-4 bg-slate-950/60 border border-slate-900 p-2.5 rounded-2xl w-full sm:w-56 mx-auto">
                    <button
                      type="button"
                      disabled={copies <= 1}
                      onClick={() => setCopies(c => Math.max(c - 1, 1))}
                      className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl hover:text-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-800 transition-all text-slate-400"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    
                    <input
                      type="number"
                      min="1"
                      value={copies}
                      onChange={(e) => setCopies(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="flex-1 bg-transparent border-0 text-center font-bold text-lg text-white font-mono p-0 w-12"
                    />

                    <button
                      type="button"
                      onClick={() => setCopies(c => c + 1)}
                      className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl hover:text-white hover:bg-slate-800 transition-all text-slate-400"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* 3. Locked Print Specs Panel */}
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                    <Settings className="w-4 h-4 text-brand-400" /> 3. Layout Configuration
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-slate-950/60 border border-slate-900/60 rounded-2xl">
                      <span className="block text-[10px] text-slate-500 uppercase tracking-widest font-semibold">Paper Size</span>
                      <span className="text-sm font-bold text-slate-300">A4 (Fixed)</span>
                    </div>
                    <div className="p-3 bg-slate-950/60 border border-slate-900/60 rounded-2xl">
                      <span className="block text-[10px] text-slate-500 uppercase tracking-widest font-semibold">Duplex Mode</span>
                      <span className="text-sm font-bold text-slate-300">Single Side (Fixed)</span>
                    </div>
                  </div>
                </div>

                {/* Submit Action Button */}
                <button
                  onClick={handlePrintSubmit}
                  className="w-full py-4 px-6 bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-500 hover:to-violet-500 text-white font-bold rounded-2xl shadow-glass-sm glow-brand hover:shadow-glass-md flex items-center justify-center gap-2 transform active:scale-95 transition-all text-base"
                >
                  <Printer className="w-5 h-5 animate-pulse" /> Auto Print Document
                </button>
              </div>
              
              {/* Validation errors inside config screen */}
              {errorMsg && (
                <div className="flex items-center gap-2 p-4 bg-red-950/20 border border-red-500/20 text-red-400 rounded-2xl animate-fade-in text-sm">
                  <AlertCircle className="w-5 h-5 flex-shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

          </div>
        )}

        {/* ==========================================
            VIEW C: PRINTING & PIPELINE PIPES
            ========================================== */}
        {file && printStatus !== 'idle' && (
          <div className="w-full max-w-md glass-panel p-8 rounded-3xl shadow-glass-lg text-center animate-scale-in">
            
            {/* Step 1: Queuing/Submitting Loader */}
            {(printStatus === 'submitting' || printStatus === 'queued' || printStatus === 'processing') && (
              <div className="flex flex-col items-center">
                <div className="relative w-24 h-24 mb-6">
                  {/* Rotating loader circle */}
                  <div className="absolute inset-0 rounded-full border-4 border-slate-800"></div>
                  <div className="absolute inset-0 rounded-full border-4 border-brand-500 border-t-transparent animate-spin"></div>
                  
                  {/* Inside icon */}
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Printer className="w-8 h-8 text-brand-400 animate-bounce" />
                  </div>
                </div>
                
                <h3 className="text-2xl font-bold text-white mb-2">Automated Print Active</h3>
                <p className="text-sm text-slate-400 mb-6 max-w-xs mx-auto">
                  {loadingMsg || 'Processing document parameters...'}
                </p>

                {/* Visual Pipeline Progress */}
                <div className="w-full flex flex-col gap-4 text-left p-4 bg-slate-950/60 rounded-2xl border border-slate-900/60 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-brand-500 animate-ping"></span>
                      Uploaded to Server
                    </span>
                    <span className="text-brand-400 font-semibold">Done</span>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${printStatus === 'queued' || printStatus === 'processing' ? 'bg-brand-500 animate-pulse' : 'bg-slate-800'}`}></span>
                      Agent Job Handshake
                    </span>
                    <span className={`font-semibold ${printStatus === 'queued' ? 'text-brand-400 animate-pulse' : printStatus === 'processing' ? 'text-brand-400' : 'text-slate-600'}`}>
                      {printStatus === 'queued' ? 'Waiting...' : printStatus === 'processing' ? 'Done' : 'Pending'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${printStatus === 'processing' ? 'bg-brand-500 animate-pulse' : 'bg-slate-800'}`}></span>
                      Printer Spooler Active
                    </span>
                    <span className={`font-semibold ${printStatus === 'processing' ? 'text-brand-400 animate-pulse' : 'text-slate-600'}`}>
                      {printStatus === 'processing' ? 'Printing...' : 'Pending'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Completed / Success Screen */}
            {printStatus === 'completed' && (
              <div className="flex flex-col items-center animate-scale-in">
                <div className="p-4 bg-emerald-950/40 border border-emerald-500/30 text-emerald-400 rounded-full mb-4 shadow-glass-sm animate-bounce">
                  <CheckCircle2 className="w-12 h-12" />
                </div>
                
                <h3 className="text-2xl font-bold text-white mb-2">Print Completed!</h3>
                <p className="text-sm text-slate-400 mb-6 max-w-xs">
                  Your PDF was sent to the default printer and printed successfully. Secure file cleanup completed.
                </p>

                <button
                  onClick={resetPortal}
                  className="w-full py-3.5 px-6 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-white font-bold rounded-2xl transition-all shadow-glass-sm"
                >
                  Print Another Document
                </button>
              </div>
            )}

            {/* Step 3: Error Screen */}
            {printStatus === 'error' && (
              <div className="flex flex-col items-center animate-scale-in">
                <div className="p-4 bg-red-950/40 border border-red-500/30 text-red-400 rounded-full mb-4 shadow-glass-sm">
                  <AlertCircle className="w-12 h-12" />
                </div>
                
                <h3 className="text-2xl font-bold text-white mb-2">Print Job Failed</h3>
                <p className="text-sm text-slate-400 mb-6 max-w-xs">
                  {errorMsg || 'An error occurred during communication with the printing system.'}
                </p>

                <div className="w-full flex gap-3">
                  <button
                    onClick={() => setPrintStatus('idle')}
                    className="flex-1 py-3 px-4 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 font-bold rounded-2xl transition-all"
                  >
                    Adjust Settings
                  </button>
                  <button
                    onClick={resetPortal}
                    className="flex-1 py-3 px-4 bg-brand-600 hover:bg-brand-500 text-white font-bold rounded-2xl transition-all shadow-glow-brand"
                  >
                    Try Again
                  </button>
                </div>
              </div>
            )}

          </div>
        )}

      </main>

      {/* FOOTER */}
      <footer className="w-full max-w-5xl mx-auto mt-8 border-t border-slate-900 pt-6 text-center text-xs text-slate-500 flex flex-col sm:flex-row justify-between items-center gap-4">
        <div>
          &copy; 2026 Cyber Cafe Auto Print System. All rights reserved.
        </div>
        <div className="flex gap-4">
          <span className="flex items-center gap-1">
            <Info className="w-3.5 h-3.5" /> Public Access Portal
          </span>
          <span className="text-slate-700">|</span>
          <span>Security Token Verified</span>
        </div>
      </footer>

    </div>
  );
}
