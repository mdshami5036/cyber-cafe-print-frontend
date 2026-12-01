import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { SpeedInsights } from '@vercel/speed-insights/react';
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
  Info,
  Palette,
  CreditCard,
  ShieldCheck,
  Zap,
  IndianRupee,
  Sparkles
} from 'lucide-react';

// Configure PDF.js Worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

// Auto-determine backend URL based on current host
const BACKEND_URL = import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:3000`;

export default function App() {
  // File & PDF Doc States
  const [file, setFile] = useState(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [rendering, setRendering] = useState(false);

  // Print Job & Rate States
  const [copies, setCopies] = useState(1);
  const [colorMode, setColorMode] = useState('bw'); // 'bw' or 'color'
  const [pageSelectionType, setPageSelectionType] = useState('all'); // 'all' or 'custom'
  const [selectedPages, setSelectedPages] = useState([]); // array of selected page numbers
  const [pageRangeInput, setPageRangeInput] = useState(''); // text input string for page range

  // UI & Payment Status States
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [loadingMsg, setLoadingMsg] = useState('');
  const [printStatus, setPrintStatus] = useState('idle'); // 'idle', 'submitting', 'queued', 'processing', 'completed', 'error'
  const [jobId, setJobId] = useState(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [rates, setRates] = useState({ bw: 5, color: 10 });

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);

  // Fetch live rates from backend dynamically
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/config/rates`)
      .then(res => res.json())
      .then(data => {
        if (data.success && data.priceBw && data.priceColor) {
          setRates({ bw: data.priceBw, color: data.priceColor });
        }
      })
      .catch(() => {});
  }, []);

  // Dynamic Pricing Calculation
  const selectedPagesCount = pageSelectionType === 'all' 
    ? (numPages > 0 ? numPages : 1)
    : (selectedPages.length > 0 ? selectedPages.length : 0);
  
  const ratePerPage = colorMode === 'color' ? rates.color : rates.bw;
  const totalPagesToPrint = selectedPagesCount * copies;
  const totalPrice = totalPagesToPrint * ratePerPage;

  // ==========================================
  // HELPER FUNCTIONS FOR PAGE RANGE
  // ==========================================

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

  // Synchronize selection state with all pages when selection type is all
  useEffect(() => {
    if (pageSelectionType === 'all') {
      const allPages = Array.from({ length: numPages }, (_, i) => i + 1);
      setSelectedPages(allPages);
    }
  }, [pageSelectionType, numPages]);

  const handleRangeInputChange = (val) => {
    setPageRangeInput(val);
    const parsed = parsePageRange(val, numPages);
    setSelectedPages(parsed);
  };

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

  const selectAllPages = () => {
    const allPages = Array.from({ length: numPages }, (_, i) => i + 1);
    setSelectedPages(allPages);
    setPageRangeInput(formatPageRange(allPages));
    setPageSelectionType('all');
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
          
          const allPages = Array.from({ length: pdf.numPages }, (_, i) => i + 1);
          setSelectedPages(allPages);
          setPageRangeInput(formatPageRange(allPages));
          setPageSelectionType('all');
          
          setFile(pdfFile);
          setRendering(false);
          setLoadingMsg('');
        } catch (err) {
          setErrorMsg('Failed to process PDF. Please check if the file is corrupted.');
          setRendering(false);
          setLoadingMsg('');
        }
      };
      fileReader.readAsArrayBuffer(pdfFile);
    } catch (err) {
      setErrorMsg('Error reading file.');
      setRendering(false);
      setLoadingMsg('');
    }
  };

  const renderPage = useCallback(async (pageNum) => {
    if (!pdfDoc || !canvasRef.current) return;
    
    setRendering(true);
    try {
      const page = await pdfDoc.getPage(pageNum);
      const sampleViewport = page.getViewport({ scale: 1 });
      const clientWidth = Math.min(window.innerWidth - 32, 420);
      const scale = clientWidth / sampleViewport.width;
      
      const viewport = page.getViewport({ scale: Math.max(scale, 0.75) });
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

  useEffect(() => {
    if (pdfDoc) {
      renderPage(currentPage);
    }
  }, [currentPage, pdfDoc, renderPage]);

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
            setLoadingMsg('Cafe Laptop received file. Auto-printing active...');
          } else if (data.status === 'completed') {
            setPrintStatus('completed');
            setLoadingMsg('');
            clearInterval(interval);
          } else if (data.status === 'error') {
            setPrintStatus('error');
            setErrorMsg(data.error || 'Print execution failed on cafe computer.');
            setLoadingMsg('');
            clearInterval(interval);
          }
        }
      } catch (err) {
        console.error('Error polling status:', err);
      }

      if (attempts > 400) {
        clearInterval(interval);
        setPrintStatus('error');
        setErrorMsg('Print request timed out. Please check if Cafe Agent is running.');
        setLoadingMsg('');
      }
    }, 1500);
  };

  // ==========================================
  // RAZORPAY PAYMENT & AUTO PRINT INTEGRATION
  // ==========================================

  const handlePaymentAndPrint = async () => {
    if (!file) return;

    if (selectedPagesCount === 0) {
      setErrorMsg('Please select at least one page to print.');
      return;
    }

    if (totalPrice <= 0) {
      setErrorMsg('Invalid price total.');
      return;
    }

    setIsProcessingPayment(true);
    setErrorMsg('');
    setLoadingMsg('Creating secure Razorpay order...');

    try {
      // Step 1: Create Razorpay Order on Backend
      const orderRes = await fetch(`${BACKEND_URL}/api/payment/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pagesCount: selectedPagesCount,
          copies: copies,
          colorMode: colorMode
        })
      });

      const orderData = await orderRes.json();

      if (!orderRes.ok || !orderData.success) {
        throw new Error(orderData.error || 'Failed to create payment order.');
      }

      setIsProcessingPayment(false);
      setLoadingMsg('Complete payment in Razorpay window...');

      // Step 2: Configure Razorpay Checkout Modal
      const options = {
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'CyberCafe Auto Print',
        description: `${selectedPagesCount} page(s) × ${copies} copy (${colorMode === 'color' ? 'Color @ ₹10' : 'B&W @ ₹5'})`,
        order_id: orderData.orderId,
        theme: { color: '#7c3aed' },
        handler: async function (response) {
          setPrintStatus('submitting');
          setLoadingMsg('Payment successful! Verifying & sending to printer...');

          try {
            const formData = new FormData();
            formData.append('pdf', file);
            formData.append('razorpay_order_id', response.razorpay_order_id);
            formData.append('razorpay_payment_id', response.razorpay_payment_id);
            formData.append('razorpay_signature', response.razorpay_signature);
            formData.append('pages', pageSelectionType === 'all' ? 'all' : formatPageRange(selectedPages));
            formData.append('copies', copies.toString());
            formData.append('colorMode', colorMode);

            // Step 3: Verify Payment & Queue Job on Backend
            const verifyRes = await fetch(`${BACKEND_URL}/api/payment/verify-and-print`, {
              method: 'POST',
              body: formData
            });

            const verifyData = await verifyRes.json();

            if (verifyRes.ok && verifyData.success) {
              setJobId(verifyData.jobId);
              setPrintStatus('queued');
              setLoadingMsg('Job queued! Waiting for Cafe Printer Agent...');
              startStatusPolling(verifyData.jobId);
            } else {
              throw new Error(verifyData.error || 'Payment signature verification failed.');
            }
          } catch (verifyErr) {
            setPrintStatus('error');
            setErrorMsg(verifyErr.message || 'Error sending file after payment.');
            setLoadingMsg('');
          }
        },
        modal: {
          ondismiss: function () {
            setIsProcessingPayment(false);
            setLoadingMsg('');
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (response) {
        setIsProcessingPayment(false);
        setPrintStatus('error');
        setErrorMsg(`Payment Failed: ${response.error.description || 'Transaction cancelled.'}`);
        setLoadingMsg('');
      });

      rzp.open();

    } catch (err) {
      setIsProcessingPayment(false);
      setPrintStatus('error');
      setErrorMsg(err.message || 'Payment initialization failed.');
      setLoadingMsg('');
    }
  };

  const resetPortal = () => {
    setFile(null);
    setPdfDoc(null);
    setNumPages(0);
    setCurrentPage(1);
    setCopies(1);
    setColorMode('bw');
    setPageSelectionType('all');
    setSelectedPages([]);
    setPageRangeInput('');
    setPrintStatus('idle');
    setJobId(null);
    setErrorMsg('');
    setLoadingMsg('');
    setIsProcessingPayment(false);
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(124,58,237,0.25),rgba(255,255,255,0))] font-sans text-slate-100 pb-28 sm:pb-12">
      
      {/* 1. HEADER BAR */}
      <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 pb-2">
        <div className="flex justify-between items-center glass-panel p-3.5 sm:p-4 rounded-2xl shadow-glass-sm border border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-tr from-brand-600 to-violet-500 rounded-xl shadow-glow-brand flex items-center justify-center">
              <Printer className="w-5 h-5 sm:w-6 sm:h-6 text-white animate-pulse" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight bg-gradient-to-r from-white via-slate-200 to-brand-400 bg-clip-text text-transparent">
                CyberCafe Print
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-400">Mobile Express Printing</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-3 py-1 bg-brand-950/60 border border-brand-500/30 text-brand-300 text-[11px] sm:text-xs font-semibold rounded-full">
              <Zap className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
              Instant Print
            </div>
          </div>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-col justify-center items-center">
        
        {/* ==========================================
            VIEW A: UPLOAD SCREEN (PHONE-FRIENDLY)
            ========================================== */}
        {!file && (
          <div className="w-full max-w-xl animate-scale-in my-auto">
            {/* Banner/Intro Card */}
            <div className="text-center mb-6">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-violet-950/80 border border-violet-500/30 text-violet-300 text-xs font-bold rounded-full mb-3 shadow-glass-sm">
                <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                B&W ₹{rates.bw}/pg • Color ₹{rates.color}/pg
              </span>
              <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white mb-2">
                Print Direct From Phone
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 max-w-sm mx-auto">
                No app installation required. Upload PDF, pay via UPI/Razorpay, auto-prints instantly.
              </p>
            </div>

            {/* Drag & Touch Drop Zone */}
            <form 
              onDragEnter={handleDrag} 
              onDragOver={handleDrag} 
              onDragLeave={handleDrag} 
              onDrop={handleDrop}
              onClick={() => fileInputRef.current.click()}
              className={`relative group w-full py-10 sm:py-12 px-5 rounded-3xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all duration-300 ${
                dragActive 
                  ? 'border-brand-500 bg-brand-950/30 shadow-glass-md scale-[1.01]' 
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
              
              <div className="p-4 bg-slate-950/80 group-hover:bg-brand-950/50 rounded-2xl border border-slate-800 group-hover:border-brand-500/40 transition-all duration-300 mb-3 shadow-glass-sm">
                <UploadCloud className="w-9 h-9 sm:w-10 sm:h-10 text-brand-400" />
              </div>
              
              <h3 className="text-base sm:text-lg font-bold text-white mb-1">
                Tap to Select PDF File
              </h3>
              <p className="text-xs text-slate-400 text-center mb-4">
                or drag & drop file from phone / computer
              </p>

              {/* Badges */}
              <div className="flex flex-wrap justify-center gap-2 text-[11px] font-semibold">
                <span className="bg-slate-950/80 text-slate-300 px-3 py-1 rounded-full border border-slate-800 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  B&W: ₹{rates.bw} / Page
                </span>
                <span className="bg-slate-950/80 text-slate-300 px-3 py-1 rounded-full border border-slate-800 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-400"></span>
                  Color: ₹{rates.color} / Page
                </span>
              </div>
            </form>

            {/* Error Display */}
            {errorMsg && (
              <div className="mt-4 flex items-center gap-2 p-3.5 bg-red-950/30 border border-red-500/30 text-red-400 rounded-2xl animate-fade-in text-xs sm:text-sm">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        )}

        {/* ==========================================
            VIEW B: CONTROL & PREVIEW SCREEN
            ========================================== */}
        {file && printStatus === 'idle' && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-scale-in">
            
            {/* LEFT COLUMN: PDF PREVIEW CANVAS */}
            <div className="lg:col-span-5 flex flex-col items-center">
              
              <button 
                onClick={resetPortal}
                className="self-start flex items-center gap-1 text-slate-400 hover:text-white transition-colors text-xs font-semibold mb-3 bg-slate-900/60 hover:bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-xl"
              >
                <ChevronLeft className="w-4 h-4" /> Change PDF
              </button>

              {/* Canvas Container */}
              <div className="relative w-full max-w-[420px] flex flex-col rounded-3xl overflow-hidden bg-slate-900/60 border border-slate-800 shadow-glass-md">
                
                <div className="relative flex justify-center items-center bg-slate-950/60 p-3 border-b border-slate-800/80 min-h-[260px]">
                  <canvas ref={canvasRef} className="rounded-xl shadow-md max-w-full" />
                  
                  {rendering && (
                    <div className="absolute inset-0 flex justify-center items-center bg-slate-950/60 backdrop-blur-sm">
                      <RefreshCw className="w-7 h-7 text-brand-400 animate-spin" />
                    </div>
                  )}

                  {/* Page Selected Toggle Badge */}
                  <button 
                    onClick={() => togglePageSelection(currentPage)}
                    className={`absolute top-3 right-3 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border backdrop-blur-md shadow-glass-sm transition-all active:scale-95 ${
                      selectedPages.includes(currentPage)
                        ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-300'
                        : 'bg-slate-950/90 border-slate-700/60 text-slate-400 hover:text-slate-200'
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

                {/* Page Navigation Controls */}
                <div className="flex justify-between items-center p-3 bg-slate-900/40 text-xs">
                  <button 
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    className="p-2 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-30 transition-all"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="font-semibold text-slate-300">
                    Page {currentPage} of {numPages}
                  </span>
                  <button 
                    disabled={currentPage >= numPages}
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, numPages))}
                    className="p-2 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-30 transition-all"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: PRINT & PRICING CONTROLS */}
            <div className="lg:col-span-7 flex flex-col gap-5">
              
              {/* Document Summary Card */}
              <div className="glass-panel p-4 rounded-3xl flex items-center justify-between shadow-glass-sm">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-brand-950/50 border border-brand-500/30 text-brand-400 rounded-2xl">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-sm truncate max-w-[170px] sm:max-w-xs">{file.name}</h3>
                    <p className="text-[11px] text-slate-400">{numPages} Total Pages</p>
                  </div>
                </div>
                <div>
                  <span className="text-[11px] font-bold text-emerald-400 bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-500/30">
                    Ready to Configure
                  </span>
                </div>
              </div>

              {/* Print Config Card */}
              <div className="glass-panel p-5 sm:p-6 rounded-3xl shadow-glass-md flex flex-col gap-5 border border-slate-800/80">
                
                {/* 1. COLOR MODE SELECTOR */}
                <div>
                  <div className="flex justify-between items-center mb-2.5">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Palette className="w-4 h-4 text-violet-400" /> 1. Select Color Mode
                    </h4>
                    <span className="text-[11px] font-bold text-amber-400 bg-amber-950/40 border border-amber-500/30 px-2.5 py-0.5 rounded-full">
                      {colorMode === 'color' ? `Color @ ₹${rates.color}/pg` : `B&W @ ₹${rates.bw}/pg`}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 bg-slate-950/70 p-1.5 rounded-2xl border border-slate-900">
                    <button
                      type="button"
                      onClick={() => setColorMode('bw')}
                      className={`py-3 px-3 rounded-xl transition-all flex flex-col items-center justify-center gap-0.5 border ${
                        colorMode === 'bw'
                          ? 'bg-gradient-to-r from-slate-800 to-slate-900 border-brand-500/50 text-white shadow-glass-sm font-bold'
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="text-sm font-bold">Black & White (B&W)</span>
                      <span className="text-[11px] text-slate-400">₹{rates.bw} / page</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setColorMode('color')}
                      className={`py-3 px-3 rounded-xl transition-all flex flex-col items-center justify-center gap-0.5 border ${
                        colorMode === 'color'
                          ? 'bg-gradient-to-r from-brand-900/60 to-violet-900/60 border-brand-500 text-white shadow-glass-sm font-bold'
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="text-sm font-bold text-violet-300">Color Print</span>
                      <span className="text-[11px] text-violet-400">₹{rates.color} / page</span>
                    </button>
                  </div>
                </div>

                {/* 2. PAGE SELECTION */}
                <div>
                  <div className="flex justify-between items-center mb-2.5">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-brand-400" /> 2. Pages to Print
                    </h4>
                    {pageSelectionType === 'custom' && (
                      <button 
                        onClick={selectAllPages}
                        className="text-[11px] font-bold text-brand-400 hover:underline"
                      >
                        Select All ({numPages})
                      </button>
                    )}
                  </div>
                  
                  <div className="grid grid-cols-2 gap-2 bg-slate-950/70 p-1.5 rounded-2xl border border-slate-900 mb-3">
                    <button
                      onClick={() => setPageSelectionType('all')}
                      className={`py-2 text-xs font-bold rounded-xl transition-all ${
                        pageSelectionType === 'all'
                          ? 'bg-brand-600 text-white shadow-glass-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      All Pages ({numPages})
                    </button>
                    <button
                      onClick={() => setPageSelectionType('custom')}
                      className={`py-2 text-xs font-bold rounded-xl transition-all ${
                        pageSelectionType === 'custom'
                          ? 'bg-brand-600 text-white shadow-glass-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Custom Selection
                    </button>
                  </div>

                  {pageSelectionType === 'custom' && (
                    <div className="flex flex-col gap-3 p-3.5 bg-slate-950/40 rounded-2xl border border-slate-900/80 text-xs">
                      <div>
                        <input
                          type="text"
                          value={pageRangeInput}
                          onChange={(e) => handleRangeInputChange(e.target.value)}
                          placeholder="e.g. 1-3, 5"
                          className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs focus:border-brand-500 transition-all font-mono"
                        />
                      </div>

                      {/* Visual Page Chips */}
                      <div className="flex flex-wrap gap-1.5 max-h-[110px] overflow-y-auto pr-1">
                        {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
                          <button
                            key={pageNum}
                            onClick={() => togglePageSelection(pageNum)}
                            className={`w-8 h-8 rounded-lg text-xs font-bold transition-all border ${
                              selectedPages.includes(pageNum)
                                ? 'bg-brand-600/40 border-brand-500 text-brand-300 font-extrabold'
                                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            {pageNum}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. COPIES COUNTER */}
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-brand-400" /> 3. Number of Copies
                  </h4>
                  <div className="flex items-center gap-4 bg-slate-950/70 border border-slate-900 p-2 rounded-2xl w-full sm:w-52 mx-auto">
                    <button
                      type="button"
                      disabled={copies <= 1}
                      onClick={() => setCopies(c => Math.max(c - 1, 1))}
                      className="p-2 bg-slate-900 border border-slate-800 rounded-xl hover:text-white disabled:opacity-30 transition-all text-slate-400"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    
                    <input
                      type="number"
                      min="1"
                      value={copies}
                      onChange={(e) => setCopies(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="flex-1 bg-transparent border-0 text-center font-bold text-base text-white font-mono p-0"
                    />

                    <button
                      type="button"
                      onClick={() => setCopies(c => c + 1)}
                      className="p-2 bg-slate-900 border border-slate-800 rounded-xl hover:text-white transition-all text-slate-400"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* 4. LIVE PRICE BREAKDOWN CARD */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-brand-950/40 to-violet-950/30 border border-brand-500/30 shadow-glass-sm flex flex-col gap-2">
                  <div className="flex justify-between items-center text-xs text-slate-300">
                    <span>Selected Pages:</span>
                    <span className="font-bold text-white">{selectedPagesCount} page(s)</span>
                  </div>
                  <div className="flex justify-between items-center text-xs text-slate-300">
                    <span>Print Copies:</span>
                    <span className="font-bold text-white">{copies} copy</span>
                  </div>
                  <div className="flex justify-between items-center text-xs text-slate-300">
                    <span>Rate Per Page ({colorMode === 'color' ? 'Color' : 'B&W'}):</span>
                    <span className="font-bold text-white">₹{ratePerPage} / page</span>
                  </div>
                  <div className="border-t border-brand-500/20 pt-2 flex justify-between items-center">
                    <span className="font-extrabold text-white text-sm flex items-center gap-1">
                      Total Payable Amount:
                    </span>
                    <span className="text-xl font-extrabold text-amber-400 font-mono">
                      ₹{totalPrice}
                    </span>
                  </div>
                </div>

                {/* DESKTOP PAYMENT ACTION BUTTON */}
                <button
                  disabled={isProcessingPayment || selectedPagesCount === 0}
                  onClick={handlePaymentAndPrint}
                  className="hidden sm:flex w-full py-4 px-6 bg-gradient-to-r from-emerald-500 via-brand-600 to-violet-600 hover:from-emerald-400 hover:to-violet-500 text-white font-extrabold rounded-2xl shadow-glass-sm glow-brand items-center justify-center gap-2 transform active:scale-98 transition-all text-base disabled:opacity-40"
                >
                  <CreditCard className="w-5 h-5" />
                  Pay ₹{totalPrice} & Auto Print
                </button>
              </div>

              {/* Error Alert */}
              {errorMsg && (
                <div className="flex items-center gap-2 p-3.5 bg-red-950/30 border border-red-500/30 text-red-400 rounded-2xl animate-fade-in text-xs sm:text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

          </div>
        )}

        {/* ==========================================
            MOBILE STICKY BOTTOM CHECKOUT BAR
            ========================================== */}
        {file && printStatus === 'idle' && (
          <div className="sm:hidden fixed bottom-0 left-0 right-0 p-3 bg-slate-950/95 border-t border-slate-800/90 backdrop-blur-xl z-50 flex items-center justify-between shadow-2xl animate-slide-up">
            <div>
              <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-bold">Total Amount</span>
              <span className="text-xl font-extrabold text-amber-400 font-mono">₹{totalPrice}</span>
              <span className="text-[10px] text-slate-400 block font-semibold">({totalPagesToPrint} pgs @ ₹{ratePerPage})</span>
            </div>

            <button
              disabled={isProcessingPayment || selectedPagesCount === 0}
              onClick={handlePaymentAndPrint}
              className="py-3 px-5 bg-gradient-to-r from-emerald-500 to-brand-600 active:scale-95 text-white font-extrabold rounded-2xl shadow-glow-brand flex items-center gap-2 text-sm disabled:opacity-40"
            >
              <CreditCard className="w-4 h-4" />
              Pay ₹{totalPrice} & Print
            </button>
          </div>
        )}

        {/* ==========================================
            VIEW C: PRINTING & PIPELINE PIPES
            ========================================== */}
        {file && printStatus !== 'idle' && (
          <div className="w-full max-w-md glass-panel p-6 sm:p-8 rounded-3xl shadow-glass-lg text-center animate-scale-in my-auto">
            
            {/* Step 1: Queuing/Submitting Loader */}
            {(printStatus === 'submitting' || printStatus === 'queued' || printStatus === 'processing') && (
              <div className="flex flex-col items-center">
                <div className="relative w-20 h-20 sm:w-24 sm:h-24 mb-5">
                  <div className="absolute inset-0 rounded-full border-4 border-slate-800"></div>
                  <div className="absolute inset-0 rounded-full border-4 border-brand-500 border-t-transparent animate-spin"></div>
                  
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Printer className="w-8 h-8 text-brand-400 animate-bounce" />
                  </div>
                </div>
                
                <h3 className="text-xl sm:text-2xl font-extrabold text-white mb-1">Printing In Progress</h3>
                <p className="text-xs sm:text-sm text-slate-400 mb-5 max-w-xs mx-auto">
                  {loadingMsg || 'Processing document parameters...'}
                </p>

                {/* Pipeline Progress Steps */}
                <div className="w-full flex flex-col gap-3 text-left p-4 bg-slate-950/70 rounded-2xl border border-slate-900 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-slate-300 font-semibold">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      Razorpay Payment Verified
                    </span>
                    <span className="text-emerald-400 font-bold">Paid ₹{totalPrice}</span>
                  </div>
                  
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-slate-300 font-semibold">
                      <span className={`w-2 h-2 rounded-full ${printStatus === 'queued' || printStatus === 'processing' ? 'bg-brand-500 animate-pulse' : 'bg-slate-800'}`}></span>
                      Agent Job Handshake
                    </span>
                    <span className={`font-bold ${printStatus === 'queued' ? 'text-brand-400 animate-pulse' : printStatus === 'processing' ? 'text-brand-400' : 'text-slate-600'}`}>
                      {printStatus === 'queued' ? 'Waiting...' : printStatus === 'processing' ? 'Done' : 'Pending'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-slate-300 font-semibold">
                      <span className={`w-2 h-2 rounded-full ${printStatus === 'processing' ? 'bg-brand-500 animate-pulse' : 'bg-slate-800'}`}></span>
                      Printer Spooler Active
                    </span>
                    <span className={`font-bold ${printStatus === 'processing' ? 'text-brand-400 animate-pulse' : 'text-slate-600'}`}>
                      {printStatus === 'processing' ? 'Printing...' : 'Pending'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Completed / Success Screen */}
            {printStatus === 'completed' && (
              <div className="flex flex-col items-center animate-scale-in">
                <div className="p-3.5 bg-emerald-950/50 border border-emerald-500/40 text-emerald-400 rounded-full mb-4 shadow-glass-sm animate-bounce">
                  <CheckCircle2 className="w-10 h-10 sm:w-12 sm:h-12" />
                </div>
                
                <h3 className="text-2xl font-extrabold text-white mb-1">Print Completed!</h3>
                <p className="text-xs sm:text-sm text-slate-400 mb-5 max-w-xs">
                  Your document was printed successfully on the cafe printer. Payment ₹{totalPrice} recorded.
                </p>

                <button 
                  onClick={resetPortal}
                  className="w-full py-3.5 px-6 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-2xl border border-slate-700 transition-all text-sm"
                >
                  Print Another PDF
                </button>
              </div>
            )}

            {/* Step 3: Error Screen */}
            {printStatus === 'error' && (
              <div className="flex flex-col items-center animate-scale-in">
                <div className="p-3.5 bg-red-950/50 border border-red-500/40 text-red-400 rounded-full mb-4 shadow-glass-sm">
                  <AlertCircle className="w-10 h-10 sm:w-12 sm:h-12" />
                </div>
                
                <h3 className="text-xl sm:text-2xl font-extrabold text-white mb-1">Print Job Error</h3>
                <p className="text-xs sm:text-sm text-red-400 mb-5 max-w-xs bg-red-950/20 p-3 rounded-xl border border-red-500/20">
                  {errorMsg || 'An error occurred during print job execution.'}
                </p>

                <button 
                  onClick={resetPortal}
                  className="w-full py-3.5 px-6 bg-brand-600 hover:bg-brand-500 text-white font-bold rounded-2xl shadow-glass-sm transition-all text-sm"
                >
                  Try Again
                </button>
              </div>
            )}
          </div>
        )}

      </main>
      <SpeedInsights />
    </div>
  );
}
